import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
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
  chronologicalMessages,
  useMessages,
  useRemoveMessage,
  useSendMessage,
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
import { MessageList } from '../MessageList/MessageList';
import { messageExcerpt, messageText } from '../MessageRow/message-menu';
import { RemoveEventDialog } from '../RemoveEventDialog/RemoveEventDialog';
import styles from './ChannelChat.module.scss';

export type ChannelChatProps = {
  channel: {
    id: string;
    name: string;
    guildId: string;
  };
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

export function ChannelChat({ channel }: ChannelChatProps): React.JSX.Element {
  const queryClient = useQueryClient();
  const currentUser = useCurrentUser();
  const messagesQuery = useMessages(channel.id);
  const sendMessage = useSendMessage(channel.id);
  const updateMessage = useUpdateMessage(channel.id);
  const removeMessage = useRemoveMessage(channel.id);
  const removeEvent = useRemoveEvent();
  const members = useGuildMembers(channel.guildId);
  const canManageEvents = members.data?.canManageMembers === true;
  const memberTiers = useMemo(
    () =>
      new Map<string, MemberTier>(
        members.data?.members.map((member) => [member.id, member.tier]) ?? [],
      ),
    [members.data],
  );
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
  const retryId = useRef<string | null>(null);
  const messages = chronologicalMessages(messagesQuery.data?.pages ?? []);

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
  }, [channel.id]);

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
      originalText: messageText(message),
    }));
    setDraft(messageText(message));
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
      await navigator.clipboard.writeText(messageText(message));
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
      </header>
      {subscribeError ? (
        <p className={styles.alert} role="alert">
          {subscribeError}
        </p>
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
        {messagesQuery.isSuccess ? (
          <MessageList
            key={channel.id}
            messages={messages}
            hasOlder={messagesQuery.hasNextPage}
            loadingOlder={messagesQuery.isFetchingNextPage}
            onLoadOlder={() => {
              void messagesQuery.fetchNextPage();
            }}
            editingMessageId={editing?.id ?? null}
            typingUsers={typingUsers}
            memberTiers={memberTiers}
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
            {messageExcerpt(messageText(pendingRemove))}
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
