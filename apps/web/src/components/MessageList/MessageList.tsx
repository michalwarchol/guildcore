import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { MemberTier } from '../../api/guilds';
import type { EventPart, Message } from '../../api/messages';
import type { TypingUser } from '../../realtime/typing';
import { messageMenuOptions } from '../MessageRow/message-menu';
import { MessageRow } from '../MessageRow/MessageRow';
import { TypingRow } from '../TypingRow/TypingRow';
import { groupMessages } from './group-messages';
import {
  contentOverflows,
  isNearBottom,
  isNearEdge,
  scrollTopAfterPrepend,
} from './scroll';
import styles from './MessageList.module.scss';

export type MessageListActions = {
  currentUserId: string;
  onEdit: (message: Message) => void;
  onCopy: (message: Message) => void;
  onRemove: (message: Message) => void;
  onUpdateEvent?: (message: Message, event: EventPart) => void;
  onRemoveEvent?: (message: Message, event: EventPart) => void;
  canManageEvents?: boolean;
};

export type MessageListProps = {
  messages: Message[];
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  actions?: MessageListActions;
  editingMessageId?: string | null;
  /** Other members typing right now; shown after the newest message. */
  typingUsers?: TypingUser[];
  /** Guild member tiers by user id, for author rings and name colors. */
  memberTiers?: ReadonlyMap<string, MemberTier>;
  /** Renders the card of a message that announces an event. */
  renderEvent?: (part: EventPart, message: Message) => ReactNode;
};

const NO_TYPERS: TypingUser[] = [];

export function MessageList({
  messages,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  actions,
  editingMessageId = null,
  typingUsers = NO_TYPERS,
  memberTiers,
  renderEvent,
}: MessageListProps): React.JSX.Element {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const lastScrollTop = useRef(0);
  const loadRequested = useRef(false);
  const pendingPrepend = useRef(false);
  const capturedHeight = useRef(0);
  const grouped = groupMessages(messages);

  useEffect(() => {
    if (!loadingOlder) {
      loadRequested.current = false;
    }
  }, [loadingOlder]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const stack = stackRef.current;
    if (!scroller || !stack || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() => {
      if (stickToBottom.current && !pendingPrepend.current) {
        scroller.scrollTop = scroller.scrollHeight;
        lastScrollTop.current = scroller.scrollTop;
      }
    });
    observer.observe(stack);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = scrollerRef.current;
    if (!element) {
      return;
    }
    if (pendingPrepend.current) {
      const nextHeight = element.scrollHeight;
      if (nextHeight !== capturedHeight.current) {
        element.scrollTop = scrollTopAfterPrepend(
          capturedHeight.current,
          nextHeight,
          element.scrollTop,
        );
        capturedHeight.current = nextHeight;
        lastScrollTop.current = element.scrollTop;
      }
      if (!loadingOlder) {
        pendingPrepend.current = false;
      }
      return;
    }
    if (stickToBottom.current) {
      element.scrollTop = element.scrollHeight;
      lastScrollTop.current = element.scrollTop;
    }
  }, [messages, loadingOlder, typingUsers]);

  function onScroll(): void {
    const element = scrollerRef.current;
    if (!element) {
      return;
    }
    const atBottom = isNearBottom(
      element.scrollHeight,
      element.scrollTop,
      element.clientHeight,
    );
    // Content growing below a pinned list (images loading) fires scroll events
    // without the reader moving up; only an upward scroll releases the pin.
    const movedUp = element.scrollTop < lastScrollTop.current;
    stickToBottom.current = atBottom || (stickToBottom.current && !movedUp);
    lastScrollTop.current = element.scrollTop;
    if (
      !contentOverflows(element.scrollHeight, element.clientHeight) ||
      !isNearEdge(element.scrollTop) ||
      !hasOlder ||
      loadingOlder ||
      loadRequested.current
    ) {
      return;
    }
    loadRequested.current = true;
    pendingPrepend.current = true;
    capturedHeight.current = element.scrollHeight;
    onLoadOlder();
  }

  return (
    <div
      ref={scrollerRef}
      className={styles.scroller}
      role="log"
      aria-label="Messages"
      onScroll={onScroll}
    >
      <div ref={stackRef} className={styles.stack}>
        {loadingOlder ? (
          <p className={styles.status}>Loading older messages</p>
        ) : null}
        {grouped.length === 0 ? (
          <p className={styles.empty}>No messages yet.</p>
        ) : (
          grouped.map((item) => (
            <MessageRow
              key={item.message.id}
              message={item.message}
              showAuthor={item.showAuthor}
              authorTier={
                item.message.author
                  ? memberTiers?.get(item.message.author.id)
                  : undefined
              }
              editing={item.message.id === editingMessageId}
              renderEvent={renderEvent}
              options={
                actions
                  ? messageMenuOptions(
                      item.message,
                      actions.currentUserId,
                      actions,
                    )
                  : undefined
              }
            />
          ))
        )}
        <div aria-live="polite" aria-atomic="false">
          {typingUsers.map((user) => (
            <TypingRow
              key={user.id}
              user={user}
              tier={memberTiers?.get(user.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
