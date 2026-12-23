import { useEffect, useId, useRef } from 'react';
import type { MemberTier } from '../../api/guilds';
import { authorName, type Message } from '../../api/messages';
import { Avatar } from '../Avatar/Avatar';
import { IconButton } from '../IconButton/IconButton';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import { MemberName } from '../MemberName/MemberName';
import { formatMessageTime } from '../MessageRow/format-message-time';
import { messageExcerpt, messageText } from '../MessageRow/message-menu';
import {
  mentionsToPlain,
  type MentionMembers,
} from '../MessageRow/mention-text';
import styles from './PinnedMessages.module.scss';

export type PinnedMessagesProps = {
  channelName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Most recently pinned first; undefined until loaded. */
  messages?: Message[];
  loading?: boolean;
  error?: boolean;
  /** Guild member tiers by user id, for author rings and name colors. */
  memberTiers?: ReadonlyMap<string, MemberTier>;
  /** Guild members by id, to name mentions in previews. */
  mentionMembers?: MentionMembers;
  /** Takes the reader to the message in the chat; the panel closes. */
  onJump: (message: Message) => void;
  onUnpin: (message: Message) => void;
  /** The message being unpinned, whose button waits. */
  unpinningId?: string | null;
};

/** The channel header's "Pinned" button and the list it opens. */
export function PinnedMessages({
  channelName,
  open,
  onOpenChange,
  messages,
  loading = false,
  error = false,
  memberTiers,
  mentionMembers,
  onJump,
  onUnpin,
  unpinningId = null,
}: PinnedMessagesProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const titleId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      if (
        event.target instanceof Node &&
        rootRef.current?.contains(event.target)
      ) {
        return;
      }
      onOpenChange(false);
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => onOpenChange(!open)}
      >
        <Icon name={Icons.Pushpin} />
        Pinned
      </button>
      {open ? (
        <div
          id={panelId}
          className={styles.panel}
          role="dialog"
          aria-labelledby={titleId}
        >
          <h2 id={titleId} className={styles.title}>
            Pinned messages
          </h2>
          <PanelBody
            channelName={channelName}
            messages={messages}
            loading={loading}
            error={error}
            memberTiers={memberTiers}
            mentionMembers={mentionMembers}
            unpinningId={unpinningId}
            onJump={(message) => {
              onOpenChange(false);
              onJump(message);
            }}
            onUnpin={onUnpin}
          />
        </div>
      ) : null}
    </div>
  );
}

type PanelBodyProps = Pick<
  PinnedMessagesProps,
  | 'channelName'
  | 'messages'
  | 'loading'
  | 'error'
  | 'memberTiers'
  | 'mentionMembers'
  | 'onJump'
  | 'onUnpin'
  | 'unpinningId'
>;

function PanelBody({
  channelName,
  messages,
  loading,
  error,
  memberTiers,
  mentionMembers,
  onJump,
  onUnpin,
  unpinningId,
}: PanelBodyProps): React.JSX.Element {
  if (error) {
    return (
      <p className={styles.error} role="alert">
        Pinned messages could not be loaded.
      </p>
    );
  }
  if (loading || !messages) {
    return (
      <p className={styles.status}>
        <LoadingIndicator label="Loading pinned messages" />
      </p>
    );
  }
  if (messages.length === 0) {
    return (
      <p
        className={styles.status}
      >{`No pinned messages in #${channelName} yet.`}</p>
    );
  }
  return (
    <ul className={styles.list}>
      {messages.map((message) => {
        const name = authorName(message.author);
        const preview = pinnedPreview(message, mentionMembers);
        const tier = message.author
          ? memberTiers?.get(message.author.id)
          : undefined;
        return (
          <li key={message.id} className={styles.item}>
            <button
              type="button"
              className={styles.jump}
              aria-label={`Jump to message from ${name}: ${preview}`}
              onClick={() => onJump(message)}
            >
              <Avatar
                name={name}
                src={message.author?.avatarUrl ?? null}
                size="sm"
                tier={tier}
                decorative
              />
              <span className={styles.body}>
                <span className={styles.header}>
                  <MemberName className={styles.name} tier={tier}>
                    {name}
                  </MemberName>
                  <time className={styles.time} dateTime={message.createdAt}>
                    {formatMessageTime(message.createdAt)}
                  </time>
                </span>
                <span className={styles.preview}>{preview}</span>
                {message.pinnedBy ? (
                  <span className={styles.pinnedBy}>
                    {`Pinned by ${message.pinnedBy.displayName}`}
                  </span>
                ) : null}
              </span>
            </button>
            <IconButton
              icon={Icons.Close}
              variant="outline"
              className={styles.unpin}
              aria-label={`Unpin message from ${name}`}
              disabled={unpinningId === message.id}
              onClick={() => onUnpin(message)}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** One line that tells the pinned messages apart, files and events included. */
export function pinnedPreview(
  message: Message,
  members?: MentionMembers,
): string {
  const text = mentionsToPlain(messageText(message), members);
  if (text) {
    return messageExcerpt(text);
  }
  const event = message.parts.find((part) => part.type === 'event');
  if (event) {
    return `Event: ${event.name}`;
  }
  const images = message.parts.filter((part) => part.type === 'image').length;
  const attachment = message.parts.find((part) => part.type === 'attachment');
  if (attachment) {
    return attachment.filename;
  }
  if (images > 0) {
    return images === 1 ? '1 image' : `${images} images`;
  }
  return 'Message';
}
