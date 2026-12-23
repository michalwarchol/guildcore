import { useCallback, useMemo, useState } from 'react';
import { useCurrentUser } from '../../api/auth';
import { allMembers, useGuildMembers, type MemberTier } from '../../api/guilds';
import {
  usePinMessage,
  usePinnedMessages,
  useRemoveMessage,
  useUnpinMessage,
  authorName,
  type Message,
} from '../../api/messages';
import { useChannelMessages } from '../../realtime/use-channel-messages';
import { useChannelTyping } from '../../realtime/use-channel-typing';
import { Alert, type AlertVariant } from '../Alert/Alert';
import { EventModal } from '../EventModal/EventModal';
import { LiveEventCard } from '../EventCard/LiveEventCard';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import { MessageComposer } from '../MessageComposer/MessageComposer';
import {
  MessageList,
  type MessageListActions,
} from '../MessageList/MessageList';
import { messageExcerpt, messageText } from '../MessageRow/message-menu';
import { mentionMembers, mentionsToPlain } from '../MessageRow/mention-text';
import { PinnedMessages } from '../PinnedMessages/PinnedMessages';
import { RemoveEventDialog } from '../RemoveEventDialog/RemoveEventDialog';
import { pinFailureMessage } from './ChannelChat.utils';
import { MentionBar } from '../MentionBar/MentionBar';
import { RemoveMessageDialog } from '../RemoveMessageDialog/RemoveMessageDialog';
import { useComposer } from './use-composer';
import { useEventActions } from './use-event-actions';
import {
  useMessageNavigation,
  type JumpRequest,
} from './use-message-navigation';
import { useOpenedSnapshot, useReadTracking } from './use-read-tracking';
import styles from './ChannelChat.module.scss';

export type { JumpRequest } from './use-message-navigation';

export type ChannelChatProps = {
  channel: {
    id: string;
    name: string;
    guildId: string;
  };
  /** Jumps to this message once the channel's history has loaded. */
  jumpRequest?: JumpRequest | null;
};

type Notice = {
  message: string;
  variant: AlertVariant;
};

export function ChannelChat(props: ChannelChatProps): React.JSX.Element {
  // Each channel starts afresh: drafts, dialogs and jumps stay with their own.
  return <ChannelChatView key={props.channel.id} {...props} />;
}

function ChannelChatView({
  channel,
  jumpRequest = null,
}: ChannelChatProps): React.JSX.Element {
  const currentUser = useCurrentUser();
  const currentUserId = currentUser.data?.id;
  const members = useGuildMembers(channel.guildId);
  const memberTiers = useMemo(
    () =>
      new Map<string, MemberTier>(
        allMembers(members.data).map((member) => [member.id, member.tier]) ??
          [],
      ),
    [members.data],
  );
  const membersById = useMemo(
    () => mentionMembers(allMembers(members.data)),
    [members.data],
  );
  const subscribeError = useChannelMessages(channel.id);
  const typingUsers = useChannelTyping(channel.id, currentUserId);

  const [notice, setNotice] = useState<Notice | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);

  const opened = useOpenedSnapshot(channel);
  const navigation = useMessageNavigation({
    channelId: channel.id,
    jumpRequest,
    opened,
    onUnavailable: () =>
      setNotice({
        message: 'That message is no longer available.',
        variant: 'danger',
      }),
  });
  const reading = useReadTracking({
    channel,
    messages: navigation.messages,
    hasOlder: navigation.hasOlder,
    opened,
    currentUserId,
  });
  const composer = useComposer({
    channelId: channel.id,
    membersById,
    onSending: navigation.jumpToLatest,
  });
  const events = useEventActions(channel);

  const [pinsOpen, setPinsOpen] = useState(false);
  const pins = usePinnedMessages(channel.id, pinsOpen);
  const pinMessage = usePinMessage(channel.id);
  const unpinMessage = useUnpinMessage(channel.id);

  const removeMessage = useRemoveMessage(channel.id);
  const [pendingRemove, setPendingRemove] = useState<Message | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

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

  function closeRemove(): void {
    setPendingRemove(null);
    setRemoveError(null);
  }

  async function confirmRemove(): Promise<void> {
    if (!pendingRemove) {
      return;
    }
    try {
      await removeMessage.mutateAsync(pendingRemove.id);
      composer.forgetRemoved(pendingRemove.id);
      closeRemove();
    } catch {
      setRemoveError('Message could not be removed.');
    }
  }

  const actions: MessageListActions | undefined = currentUserId
    ? {
        currentUserId,
        onEdit: composer.beginEdit,
        onCopy: (message) => {
          void copyMessage(message);
        },
        onRemove: (message) => {
          setRemoveError(null);
          setPendingRemove(message);
        },
        onUpdateEvent: (_message, event) => events.beginUpdate(event),
        onRemoveEvent: events.beginRemove,
        canManageEvents: members.data?.canManageMembers === true,
        onPin: (message) => togglePin(message, true),
        onUnpin: (message) => togglePin(message, false),
      }
    : undefined;

  const mentions = reading.mentions;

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
          onJump={(message) => navigation.jumpTo(message.id)}
          onUnpin={(message) => togglePin(message, false)}
        />
      </header>
      {subscribeError ? (
        <p className={styles.alert} role="alert">
          {subscribeError}
        </p>
      ) : null}
      {mentions && mentions.count > 0 ? (
        <MentionBar
          count={mentions.count}
          onJump={() => navigation.jumpTo(mentions.oldestMessageId)}
        />
      ) : null}
      <div className={styles.transcript}>
        {navigation.loading ? (
          <p className={styles.status}>
            <LoadingIndicator label="Loading messages" />
          </p>
        ) : null}
        {navigation.failed ? (
          <p className={styles.alert} role="alert">
            Messages could not be loaded.
          </p>
        ) : null}
        {navigation.ready ? (
          <MessageList
            // A fresh list per mode: leaving a window lands on the newest messages.
            key={navigation.mode}
            {...navigation.listProps}
            editingMessageId={composer.editingMessageId}
            typingUsers={typingUsers}
            memberTiers={memberTiers}
            currentUserId={currentUserId}
            mentionMembers={membersById}
            trackSeenIds={reading.trackSeenIds}
            onMessagesSeen={reading.onMessagesSeen}
            trackReadIds={reading.trackReadIds}
            onMessagesRead={reading.onMessagesRead}
            unreadDividerId={reading.unreadDividerId}
            actions={actions}
            renderEvent={(part) => (
              <LiveEventCard
                part={part}
                guildId={channel.guildId}
                currentUserId={currentUserId}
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
        channelName={channel.name}
        {...composer.composerProps}
        onCreateEvent={events.beginCreate}
        members={members.data ? allMembers(members.data) : undefined}
      />
      <EventModal {...events.modalProps} />
      <RemoveEventDialog {...events.removeDialogProps} />
      <RemoveMessageDialog
        open={pendingRemove !== null}
        authorName={authorName(pendingRemove?.author ?? null)}
        excerpt={
          pendingRemove
            ? messageExcerpt(
                mentionsToPlain(messageText(pendingRemove), membersById),
              )
            : null
        }
        pending={removeMessage.isPending}
        error={removeError}
        onCancel={closeRemove}
        onConfirm={() => {
          void confirmRemove();
        }}
      />
    </section>
  );
}
