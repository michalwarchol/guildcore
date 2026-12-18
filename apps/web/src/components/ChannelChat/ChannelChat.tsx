import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useCurrentUser } from '../../api/auth';
import { ApiError } from '../../api/errors';
import { eventQueryKey } from '../../api/event-cache';
import {
  useRemoveEvent,
  type EventDetails,
  type GuildEvent,
} from '../../api/events';
import { useGuildMembers, type MemberTier } from '../../api/guilds';
import {
  mentionsIn,
  useMarkMentionsRead,
  useUnreadMentions,
} from '../../api/mentions';
import {
  channelReadState,
  isAfter,
  isChannelUnread,
  readPositionOf,
  useGuildReadState,
  useMarkChannelRead,
  type ReadPosition,
} from '../../api/read-state';
import {
  chronologicalMessages,
  MAX_PINNED_MESSAGES,
  useMessages,
  messageWindowsQueryKey,
  useMessageWindow,
  usePinMessage,
  usePinnedMessages,
  useRemoveMessage,
  useSendMessage,
  useUnpinMessage,
  useUpdateMessage,
  authorName,
  type EventPart,
  type Message,
  type MessageFiles,
} from '../../api/messages';
import { useChannelMessages } from '../../realtime/use-channel-messages';
import { useChannelTyping } from '../../realtime/use-channel-typing';
import { useTypingEmitter } from '../../realtime/use-typing-emitter';
import { Alert, type AlertVariant } from '../Alert/Alert';
import { Button } from '../Button/Button';
import { EventModal } from '../EventModal/EventModal';
import { Dialog } from '../Dialog/Dialog';
import { LiveEventCard } from '../EventCard/LiveEventCard';
import { MessageComposer } from '../MessageComposer/MessageComposer';
import { MessageList, type FocusRequest } from '../MessageList/MessageList';
import { messageExcerpt, messageText } from '../MessageRow/message-menu';
import {
  decodeMentions,
  mentionMembers,
  mentionsToPlain,
  messageMentions,
} from '../MessageRow/mention-text';
import { PinnedMessages } from '../PinnedMessages/PinnedMessages';
import { RemoveEventDialog } from '../RemoveEventDialog/RemoveEventDialog';
import styles from './ChannelChat.module.scss';

/** A request from outside the chat to bring a message into view. */
export type JumpRequest = {
  messageId: string;
  /** A new key asks again, even for the same message. */
  key: number;
};

export type ChannelChatProps = {
  channel: {
    id: string;
    name: string;
    guildId: string;
  };
  /** Jumps to this message once the channel's history has loaded. */
  jumpRequest?: JumpRequest | null;
};

type PendingEventRemoval = {
  message: Message;
  event: EventPart;
};

type Editing = {
  id: string;
  previousDraft: string;
  originalText: string;
};

/** Where the reader had read up to when they opened the channel. */
type OpenedAt = {
  channelId: string;
  /** Null when nothing was unread: no divider. */
  since: ReadPosition | null;
};

export function ChannelChat({
  channel,
  jumpRequest = null,
}: ChannelChatProps): React.JSX.Element {
  const queryClient = useQueryClient();
  const currentUser = useCurrentUser();
  const messagesQuery = useMessages(channel.id);
  const sendMessage = useSendMessage(channel.id);
  const updateMessage = useUpdateMessage(channel.id);
  const removeMessage = useRemoveMessage(channel.id);
  const removeEvent = useRemoveEvent();
  const pinMessage = usePinMessage(channel.id);
  const unpinMessage = useUnpinMessage(channel.id);
  const members = useGuildMembers(channel.guildId);
  const canManageEvents = members.data?.canManageMembers === true;
  const memberTiers = useMemo(
    () =>
      new Map<string, MemberTier>(
        members.data?.members.map((member) => [member.id, member.tier]) ?? [],
      ),
    [members.data],
  );
  const membersById = useMemo(
    () => mentionMembers(members.data?.members),
    [members.data],
  );
  const unreadMentions = useUnreadMentions(channel.guildId);
  const channelMentions = mentionsIn(unreadMentions.data, channel.id);
  const markSeen = useMarkMentionsRead(channel.guildId, channel.id);
  const readState = useGuildReadState(channel.guildId);
  const channelRead = channelReadState(readState.data, channel.id);
  const markRead = useMarkChannelRead(channel.guildId, channel.id);
  const [opened, setOpened] = useState<OpenedAt | null>(null);
  const openedHere = opened?.channelId === channel.id ? opened : null;
  const subscribeError = useChannelMessages(channel.id);
  const typingUsers = useChannelTyping(channel.id, currentUser.data?.id);
  const typing = useTypingEmitter(channel.id);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    message: string;
    variant: AlertVariant;
  } | null>(null);
  const [pendingRemove, setPendingRemove] = useState<Message | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [updatingEvent, setUpdatingEvent] = useState<EventDetails | null>(null);
  const [pendingEventRemoval, setPendingEventRemoval] =
    useState<PendingEventRemoval | null>(null);
  const [removeEventError, setRemoveEventError] = useState<string | null>(null);
  const removeTitleId = useId();
  const dismissNotice = useCallback(() => setNotice(null), []);
  const [pinsOpen, setPinsOpen] = useState(false);
  // Set while reading a window of older history opened by a jump.
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const pins = usePinnedMessages(channel.id, pinsOpen);
  const windowQuery = useMessageWindow(channel.id, anchorId);
  const retryId = useRef<string | null>(null);
  const focusKey = useRef(0);
  const handledJumpKey = useRef<number | null>(null);
  const liveMessages = chronologicalMessages(messagesQuery.data?.pages ?? []);
  const windowMessages = chronologicalMessages(windowQuery.data?.pages ?? []);
  const detached = anchorId !== null;
  const messages = detached ? windowMessages : liveMessages;
  const currentUserId = currentUser.data?.id;
  const hasUnreadMentions = (channelMentions?.count ?? 0) > 0;
  // Only messages that mention the reader are watched, and only while some
  // mention in this channel is unread: reading the rest changes nothing.
  const mentionIdsKey =
    hasUnreadMentions && currentUserId
      ? messages
          .filter((message) => messageMentions(message, currentUserId))
          .map((message) => message.id)
          .join(',')
      : '';
  const trackSeenIds = useMemo(
    () => new Set(mentionIdsKey ? mentionIdsKey.split(',') : []),
    [mentionIdsKey],
  );
  // Others' messages past the read marker; seeing one reads up to it.
  const readMarker = channelRead ? readPositionOf(channelRead) : null;
  const readIdsKey =
    readMarker && currentUserId
      ? messages
          .filter(
            (message) =>
              message.author?.id !== currentUserId &&
              isAfter(message, readMarker),
          )
          .map((message) => message.id)
          .join(',')
      : '';
  const trackReadIds = useMemo(
    () => new Set(readIdsKey ? readIdsKey.split(',') : []),
    [readIdsKey],
  );
  const hasOlder = detached
    ? windowQuery.hasNextPage
    : messagesQuery.hasNextPage;
  const unreadDividerId = firstUnreadId(
    messages,
    openedHere?.since ?? null,
    currentUserId,
    hasOlder,
  );

  function readMessages(messageIds: string[]): void {
    const seen = new Set(messageIds);
    const newest = messages.findLast((message) => seen.has(message.id));
    if (newest) {
      markRead(newest);
    }
  }

  // Keeps where the reader was when the channel opened, for the divider:
  // reading on moves the marker, not the divider.
  useEffect(() => {
    if (openedHere || !channelRead) {
      return;
    }
    setOpened({
      channelId: channel.id,
      since: isChannelUnread(channelRead) ? readPositionOf(channelRead) : null,
    });
  }, [channel.id, channelRead, openedHere]);

  useEffect(() => {
    setDraft('');
    setEditing(null);
    setSendError(null);
    setNotice(null);
    setPendingRemove(null);
    setRemoveError(null);
    setCreatingEvent(false);
    setUpdatingEvent(null);
    setPendingEventRemoval(null);
    setRemoveEventError(null);
    setPinsOpen(false);
    setAnchorId(null);
    setFocusRequest(null);
  }, [channel.id]);

  // Runs after the reset above, so a jump into a newly opened channel stays.
  // Waiting for the live history means a recent message is scrolled to
  // instead of opening a window around it.
  const liveLoaded = messagesQuery.isSuccess;
  const jumpFromOutside = useEffectEvent((messageId: string) => {
    jumpTo(messageId);
  });
  useEffect(() => {
    if (
      !jumpRequest ||
      !liveLoaded ||
      handledJumpKey.current === jumpRequest.key
    ) {
      return;
    }
    handledJumpKey.current = jumpRequest.key;
    jumpFromOutside(jumpRequest.messageId);
  }, [jumpRequest, liveLoaded]);

  // More unread messages than the first page holds: open the history at the
  // last message read instead, so the divider is on screen. A jump asked for
  // from outside (a mention, a notification) wins.
  const openedSince = openedHere?.since ?? null;
  const openedChannelId = openedHere?.channelId ?? null;
  const handledOpenJump = useRef<string | null>(null);
  const jumpToLastRead = useEffectEvent((since: ReadPosition) => {
    const oldest = liveMessages[0];
    if (
      jumpRequest ||
      !since.id ||
      !oldest ||
      !messagesQuery.hasNextPage ||
      !isAfter(oldest, since)
    ) {
      return;
    }
    focusKey.current += 1;
    setFocusRequest({
      messageId: since.id,
      key: focusKey.current,
      highlight: false,
    });
    setAnchorId(since.id);
  });
  useEffect(() => {
    if (
      !liveLoaded ||
      openedChannelId === null ||
      handledOpenJump.current === openedChannelId
    ) {
      return;
    }
    handledOpenJump.current = openedChannelId;
    if (openedSince) {
      jumpToLastRead(openedSince);
    }
  }, [liveLoaded, openedChannelId, openedSince]);

  const windowFailed = windowQuery.isError;
  useEffect(() => {
    if (!windowFailed) {
      return;
    }
    // Typically removed after it was listed; stay on the live history, and
    // forget the failure so a later jump asks again.
    queryClient.removeQueries({ queryKey: messageWindowsQueryKey(channel.id) });
    setAnchorId(null);
    setFocusRequest(null);
    setNotice({
      message: 'That message is no longer available.',
      variant: 'danger',
    });
  }, [windowFailed, queryClient, channel.id]);

  /**
   * Brings a message into view. One already loaded is scrolled to; any other
   * opens a window of history around it instead of loading every page between.
   */
  function jumpTo(messageId: string): void {
    focusKey.current += 1;
    setFocusRequest({ messageId, key: focusKey.current });
    if (messages.some((loaded) => loaded.id === messageId)) {
      return;
    }
    const inLive = liveMessages.some((loaded) => loaded.id === messageId);
    setAnchorId(inLive ? null : messageId);
  }

  function jumpToLatest(): void {
    setAnchorId(null);
    setFocusRequest(null);
  }

  function togglePin(message: Message, pin: boolean): void {
    const mutation = pin ? pinMessage : unpinMessage;
    mutation.mutate(message.id, {
      onSuccess: () => {
        setNotice({
          message: pin ? 'Message pinned' : 'Message unpinned',
          variant: 'info',
        });
      },
      onError: (error) => {
        setNotice({
          message: pinFailureMessage(error, pin),
          variant: 'danger',
        });
      },
    });
  }

  function beginEventUpdate(part: EventPart): void {
    const live = queryClient.getQueryData<GuildEvent>(
      eventQueryKey(part.eventId),
    );
    setUpdatingEvent(
      live ?? { ...part, id: part.eventId, channelId: channel.id },
    );
  }

  function closeEventModal(): void {
    setCreatingEvent(false);
    setUpdatingEvent(null);
  }

  function closeEventRemoval(): void {
    setPendingEventRemoval(null);
    setRemoveEventError(null);
  }

  function confirmEventRemoval(): void {
    if (!pendingEventRemoval) {
      return;
    }
    const { message, event } = pendingEventRemoval;
    removeEvent.mutate(
      {
        id: event.eventId,
        guildId: channel.guildId,
        channelId: channel.id,
        messageId: message.id,
      },
      {
        onSuccess: closeEventRemoval,
        onError: (error) => {
          if (error instanceof ApiError && error.status === 404) {
            // Someone else removed it first; the socket tidies up the rest.
            closeEventRemoval();
            return;
          }
          setRemoveEventError('Event could not be removed.');
        },
      },
    );
  }

  function changeDraft(text: string): void {
    setDraft(text);
    // Editing an old message is not "typing" a new one.
    if (!editing) {
      typing.update(text);
    }
  }

  function beginEdit(message: Message): void {
    typing.stop();
    setEditing((current) => ({
      id: message.id,
      previousDraft: current?.previousDraft ?? draft,
      originalText: mentionsToPlain(messageText(message), membersById),
    }));
    setDraft(decodeMentions(messageText(message), membersById));
    setSendError(null);
  }

  function cancelEdit(): void {
    setDraft(editing?.previousDraft ?? '');
    setEditing(null);
    setSendError(null);
  }

  async function send(text: string, files: MessageFiles): Promise<void> {
    if (editing) {
      try {
        await updateMessage.mutateAsync({ messageId: editing.id, text });
        setDraft(editing.previousDraft);
        setEditing(null);
        setSendError(null);
      } catch (error) {
        setSendError(updateFailureMessage(error));
        throw error;
      }
      return;
    }
    const clientMessageId = retryId.current ?? crypto.randomUUID();
    retryId.current = clientMessageId;
    typing.stop();
    // A new message lands at the end: follow it out of an older window.
    jumpToLatest();
    try {
      await sendMessage.mutateAsync({ text, clientMessageId, ...files });
      retryId.current = null;
      setSendError(null);
    } catch (error) {
      setSendError(sendFailureMessage(error));
      throw error;
    }
  }

  async function copyMessage(message: Message): Promise<void> {
    try {
      await navigator.clipboard.writeText(
        mentionsToPlain(messageText(message), membersById),
      );
      setNotice({ message: 'Message copied', variant: 'info' });
    } catch {
      setNotice({
        message: 'Message could not be copied.',
        variant: 'danger',
      });
    }
  }

  async function confirmRemove(): Promise<void> {
    if (!pendingRemove) {
      return;
    }
    try {
      await removeMessage.mutateAsync(pendingRemove.id);
      if (editing?.id === pendingRemove.id) {
        setDraft(editing.previousDraft);
        setEditing(null);
      }
      setPendingRemove(null);
      setRemoveError(null);
    } catch {
      setRemoveError('Message could not be removed.');
    }
  }

  return (
    <section className={styles.chat} aria-label={`${channel.name} chat`}>
      <header className={styles.header}>
        <h1>#{channel.name}</h1>
        <PinnedMessages
          channelName={channel.name}
          open={pinsOpen}
          onOpenChange={setPinsOpen}
          messages={pins.data?.messages}
          loading={pins.isPending}
          error={pins.isError}
          memberTiers={memberTiers}
          mentionMembers={membersById}
          unpinningId={
            unpinMessage.isPending ? (unpinMessage.variables ?? null) : null
          }
          onJump={(message) => jumpTo(message.id)}
          onUnpin={(message) => togglePin(message, false)}
        />
      </header>
      {subscribeError ? (
        <p className={styles.alert} role="alert">
          {subscribeError}
        </p>
      ) : null}
      {channelMentions && channelMentions.count > 0 ? (
        <div className={styles.mentionBar}>
          <span className={styles.mentionCount}>
            {channelMentions.count === 1
              ? '1 unread mention'
              : `${channelMentions.count} unread mentions`}
          </span>
          <button
            type="button"
            className={styles.mentionJump}
            onClick={() => jumpTo(channelMentions.oldestMessageId)}
          >
            Jump to mention
          </button>
        </div>
      ) : null}
      <div className={styles.transcript}>
        {messagesQuery.isPending ? (
          <p className={styles.status}>Loading messages</p>
        ) : null}
        {messagesQuery.isError ? (
          <p className={styles.alert} role="alert">
            Messages could not be loaded.
          </p>
        ) : null}
        {detached && windowQuery.isPending ? (
          <p className={styles.status}>Loading messages</p>
        ) : null}
        {(detached ? windowQuery.isSuccess : messagesQuery.isSuccess) ? (
          <MessageList
            // A fresh list per mode: leaving a window lands on the newest messages.
            key={`${channel.id}:${anchorId ?? 'live'}`}
            messages={messages}
            hasOlder={hasOlder}
            loadingOlder={
              detached
                ? windowQuery.isFetchingNextPage
                : messagesQuery.isFetchingNextPage
            }
            onLoadOlder={() => {
              void (detached
                ? windowQuery.fetchNextPage()
                : messagesQuery.fetchNextPage());
            }}
            hasNewer={detached && windowQuery.hasPreviousPage}
            loadingNewer={detached && windowQuery.isFetchingPreviousPage}
            onLoadNewer={() => {
              void windowQuery.fetchPreviousPage();
            }}
            detached={detached}
            onJumpToLatest={jumpToLatest}
            focusRequest={focusRequest}
            editingMessageId={editing?.id ?? null}
            typingUsers={typingUsers}
            memberTiers={memberTiers}
            currentUserId={currentUserId}
            mentionMembers={membersById}
            trackSeenIds={trackSeenIds}
            onMessagesSeen={markSeen}
            trackReadIds={trackReadIds}
            onMessagesRead={readMessages}
            unreadDividerId={unreadDividerId}
            actions={
              currentUser.data
                ? {
                    currentUserId: currentUser.data.id,
                    onEdit: beginEdit,
                    onCopy: (message) => {
                      void copyMessage(message);
                    },
                    onRemove: (message) => {
                      setRemoveError(null);
                      setPendingRemove(message);
                    },
                    onUpdateEvent: (_message, event) => beginEventUpdate(event),
                    onRemoveEvent: (message, event) => {
                      setRemoveEventError(null);
                      setPendingEventRemoval({ message, event });
                    },
                    canManageEvents,
                    onPin: (message) => togglePin(message, true),
                    onUnpin: (message) => togglePin(message, false),
                  }
                : undefined
            }
            renderEvent={(part) => (
              <LiveEventCard
                part={part}
                guildId={channel.guildId}
                currentUserId={currentUser.data?.id}
              />
            )}
          />
        ) : null}
      </div>
      {notice ? (
        <Alert
          message={notice.message}
          variant={notice.variant}
          onDismiss={dismissNotice}
        />
      ) : null}
      <MessageComposer
        key={channel.id}
        channelName={channel.name}
        value={draft}
        onValueChange={changeDraft}
        editing={editing !== null}
        editingPreview={
          editing ? messageExcerpt(editing.originalText) : undefined
        }
        sending={sendMessage.isPending || updateMessage.isPending}
        error={sendError}
        onCancel={editing ? cancelEdit : undefined}
        onCreateEvent={() => setCreatingEvent(true)}
        members={members.data?.members}
        onSend={send}
      />
      <EventModal
        channelId={channel.id}
        channelName={channel.name}
        event={updatingEvent}
        open={creatingEvent || updatingEvent !== null}
        onClose={closeEventModal}
      />
      <RemoveEventDialog
        open={pendingEventRemoval !== null}
        eventName={pendingEventRemoval?.event.name ?? ''}
        pending={removeEvent.isPending}
        error={removeEventError}
        onCancel={closeEventRemoval}
        onConfirm={confirmEventRemoval}
      />
      <Dialog
        open={pendingRemove !== null}
        onClose={() => {
          if (removeMessage.isPending) {
            return;
          }
          setPendingRemove(null);
          setRemoveError(null);
        }}
        title="Remove message"
        titleId={removeTitleId}
      >
        <p className={styles.confirm}>
          {`Remove ${authorName(pendingRemove?.author ?? null)}'s message? This cannot be undone.`}
        </p>
        {pendingRemove ? (
          <blockquote className={styles.quote}>
            {messageExcerpt(
              mentionsToPlain(messageText(pendingRemove), membersById),
            )}
          </blockquote>
        ) : null}
        {removeError ? (
          <p className={styles.confirmError} role="alert">
            {removeError}
          </p>
        ) : null}
        <div className={styles.confirmActions}>
          <Button
            type="button"
            variant="outline"
            disabled={removeMessage.isPending}
            onClick={() => {
              setPendingRemove(null);
              setRemoveError(null);
            }}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={removeMessage.isPending}
            onClick={() => {
              void confirmRemove();
            }}
          >
            Remove
          </Button>
        </div>
      </Dialog>
    </section>
  );
}

/**
 * The first message from someone else after `since`, if the message before it
 * is loaded too: otherwise the unread run starts further up, out of sight.
 */
export function firstUnreadId(
  messages: Message[],
  since: ReadPosition | null,
  currentUserId: string | undefined,
  hasOlder: boolean,
): string | null {
  if (!since || !currentUserId) {
    return null;
  }
  const index = messages.findIndex(
    (message) =>
      message.author?.id !== currentUserId && isAfter(message, since),
  );
  if (index < 0 || (index === 0 && hasOlder)) {
    return null;
  }
  return messages[index].id;
}

function sendFailureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'You cannot send messages in this channel.';
    }
    if (error.status === 429) {
      return 'Too many messages. Wait a moment and try again.';
    }
    if (error.status === 413) {
      return error.formMessage ?? 'A file is too large.';
    }
    if (error.status === 415) {
      return error.formMessage ?? 'One of the files is not a supported type.';
    }
    if (error.status === 400 && error.formMessage) {
      return error.formMessage;
    }
  }
  return 'Message could not be sent.';
}

function pinFailureMessage(error: unknown, pin: boolean): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'You cannot pin messages in this channel.';
    }
    // The client reads 409 bodies as a generic conflict. A deleted message
    // has no menu, so a refused pin means the channel is full.
    if (error.status === 409 && pin) {
      return `This channel already has ${MAX_PINNED_MESSAGES} pinned messages.`;
    }
    if (error.status === 409) {
      return 'This message was removed.';
    }
  }
  return pin
    ? 'Message could not be pinned.'
    : 'Message could not be unpinned.';
}

function updateFailureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'You cannot edit this message.';
    }
    if (error.status === 409) {
      return 'This message can no longer be edited.';
    }
    if (error.status === 400 && error.formMessage) {
      return error.formMessage;
    }
  }
  return 'Message could not be updated.';
}
