import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { MemberTier } from '../../api/guilds';
import type { EventPart, Message } from '../../api/messages';
import type { TypingUser } from '../../realtime/typing';
import { Button } from '../Button/Button';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import { messageMenuOptions } from '../MessageRow/message-menu';
import type { MentionMembers } from '../MessageRow/mention-text';
import { MessageRow } from '../MessageRow/MessageRow';
import { TypingRow } from '../TypingRow/TypingRow';
import { groupMessages } from './group-messages';
import { isPageVisible, useSeenMessages } from './use-seen-messages';
import {
  contentOverflows,
  isFarFromBottom,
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
  onPin?: (message: Message) => void;
  onUnpin?: (message: Message) => void;
};

/** Asks the list to bring a message into view; a new key asks again. */
export type FocusRequest = {
  messageId: string;
  key: number;
  /** Flash the message and move focus to it; on unless false. */
  highlight?: boolean;
};

export type MessageListProps = {
  messages: Message[];
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  /** More messages below the loaded ones, when showing a past window. */
  hasNewer?: boolean;
  loadingNewer?: boolean;
  onLoadNewer?: () => void;
  /**
   * The list shows a window of older history rather than the newest
   * messages. It does not stick to the bottom and offers a way back.
   */
  detached?: boolean;
  /** Returns to the newest messages; also called when a window catches up. */
  onJumpToLatest?: () => void;
  focusRequest?: FocusRequest | null;
  actions?: MessageListActions;
  editingMessageId?: string | null;
  /** Other members typing right now; shown after the newest message. */
  typingUsers?: TypingUser[];
  /** Guild member tiers by user id, for author rings and name colors. */
  memberTiers?: ReadonlyMap<string, MemberTier>;
  /** Renders the card of a message that announces an event. */
  renderEvent?: (part: EventPart, message: Message) => ReactNode;
  /** The reader, so mentions of them stand out. */
  currentUserId?: string;
  /** Guild members by id, to name mentions. */
  mentionMembers?: MentionMembers;
  /** Messages to watch until the reader has really seen them. */
  trackSeenIds?: ReadonlySet<string>;
  /** Called with tracked messages once they have been on screen long enough. */
  onMessagesSeen?: (messageIds: string[]) => void;
  /** Unread messages to watch for the channel's read marker. */
  trackReadIds?: ReadonlySet<string>;
  /** Called with watched unread messages once the reader has seen them. */
  onMessagesRead?: (messageIds: string[]) => void;
  /** The first message that was unread when the channel was opened. */
  unreadDividerId?: string | null;
};

const NO_TYPERS: TypingUser[] = [];
const READ_MARKER_SEEN = { dwellMs: 0, isAttentive: isPageVisible };
const HIGHLIGHT_MS = 2400;

export function MessageList({
  messages,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  hasNewer = false,
  loadingNewer = false,
  onLoadNewer,
  detached = false,
  onJumpToLatest,
  focusRequest = null,
  actions,
  editingMessageId = null,
  typingUsers = NO_TYPERS,
  memberTiers,
  renderEvent,
  currentUserId,
  mentionMembers,
  trackSeenIds,
  onMessagesSeen,
  trackReadIds,
  onMessagesRead,
  unreadDividerId = null,
}: MessageListProps): React.JSX.Element {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(!detached);
  const lastScrollTop = useRef(0);
  const loadRequested = useRef(false);
  const newerRequested = useRef(false);
  const pendingPrepend = useRef(false);
  const capturedHeight = useRef(0);
  const handledFocus = useRef<number | null>(null);
  const [farFromBottom, setFarFromBottom] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const grouped = groupMessages(messages);
  useSeenMessages(
    scrollerRef,
    stackRef,
    trackSeenIds,
    onMessagesSeen,
    messages,
  );
  // Unlike mentions, a message is read the moment it is on screen in a
  // visible tab: no dwell, and another window may have focus.
  useSeenMessages(
    scrollerRef,
    stackRef,
    trackReadIds,
    onMessagesRead,
    messages,
    READ_MARKER_SEEN,
  );

  useEffect(() => {
    if (!loadingOlder) {
      loadRequested.current = false;
    }
  }, [loadingOlder]);

  useEffect(() => {
    if (!loadingNewer) {
      newerRequested.current = false;
    }
  }, [loadingNewer]);

  useEffect(() => {
    if (highlightedId === null) {
      return;
    }
    const timer = setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightedId]);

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

  // Runs after the bottom pin above, so a jump wins over sticking to the end.
  useLayoutEffect(() => {
    const stack = stackRef.current;
    if (!focusRequest || !stack || handledFocus.current === focusRequest.key) {
      return;
    }
    const row = Array.from(
      stack.querySelectorAll<HTMLElement>('[data-message-id]'),
    ).find((element) => element.dataset.messageId === focusRequest.messageId);
    if (!row) {
      // Not rendered yet: the window holding it is still loading.
      return;
    }
    handledFocus.current = focusRequest.key;
    stickToBottom.current = false;
    row.scrollIntoView({ block: 'center' });
    lastScrollTop.current = scrollerRef.current?.scrollTop ?? 0;
    if (focusRequest.highlight !== false) {
      row.focus({ preventScroll: true });
      setHighlightedId(focusRequest.messageId);
    }
  }, [focusRequest, messages]);

  function onScroll(): void {
    const element = scrollerRef.current;
    if (!element) {
      return;
    }
    const { scrollHeight, scrollTop, clientHeight } = element;
    const atBottom = isNearBottom(scrollHeight, scrollTop, clientHeight);
    // Content growing below a pinned list (images loading) fires scroll events
    // without the reader moving up; only an upward scroll releases the pin.
    // A window with newer messages still to load never pins.
    const movedUp = scrollTop < lastScrollTop.current;
    stickToBottom.current =
      !detached && (atBottom || (stickToBottom.current && !movedUp));
    lastScrollTop.current = scrollTop;
    setFarFromBottom(isFarFromBottom(scrollHeight, scrollTop, clientHeight));

    if (atBottom && detached && !hasNewer && !loadingNewer) {
      // The window has caught up with the newest messages: rejoin them.
      onJumpToLatest?.();
      return;
    }
    if (
      atBottom &&
      hasNewer &&
      !loadingNewer &&
      !newerRequested.current &&
      onLoadNewer
    ) {
      newerRequested.current = true;
      onLoadNewer();
    }
    if (
      !contentOverflows(scrollHeight, clientHeight) ||
      !isNearEdge(scrollTop) ||
      !hasOlder ||
      loadingOlder ||
      loadRequested.current
    ) {
      return;
    }
    loadRequested.current = true;
    pendingPrepend.current = true;
    capturedHeight.current = scrollHeight;
    onLoadOlder();
  }

  function jumpToLatest(): void {
    if (detached) {
      onJumpToLatest?.();
      return;
    }
    const element = scrollerRef.current;
    if (!element) {
      return;
    }
    stickToBottom.current = true;
    element.scrollTop = element.scrollHeight;
    lastScrollTop.current = element.scrollTop;
    setFarFromBottom(false);
  }

  return (
    <div className={styles.root}>
      <div
        ref={scrollerRef}
        className={styles.scroller}
        role="log"
        aria-label="Messages"
        onScroll={onScroll}
      >
        <div ref={stackRef} className={styles.stack}>
          {loadingOlder ? (
            <p className={styles.status}>
              <LoadingIndicator label="Loading older messages" />
            </p>
          ) : null}
          {grouped.length === 0 ? (
            <p className={styles.empty}>No messages yet.</p>
          ) : (
            grouped.map((item) => (
              <Fragment key={item.message.id}>
                {item.message.id === unreadDividerId ? (
                  <div
                    className={styles.unreadDivider}
                    role="separator"
                    aria-label="New messages"
                  >
                    <span>New messages</span>
                  </div>
                ) : null}
                <MessageRow
                  message={item.message}
                  // The first new message starts a group of its own.
                  showAuthor={
                    item.showAuthor || item.message.id === unreadDividerId
                  }
                  authorTier={
                    item.message.author
                      ? memberTiers?.get(item.message.author.id)
                      : undefined
                  }
                  editing={item.message.id === editingMessageId}
                  highlighted={item.message.id === highlightedId}
                  renderEvent={renderEvent}
                  currentUserId={currentUserId ?? actions?.currentUserId}
                  mentionMembers={mentionMembers}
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
              </Fragment>
            ))
          )}
          {loadingNewer ? (
            <p className={styles.status}>
              <LoadingIndicator label="Loading newer messages" />
            </p>
          ) : null}
          {detached ? null : (
            <div aria-live="polite" aria-atomic="false">
              {typingUsers.map((user) => (
                <TypingRow
                  key={user.id}
                  user={user}
                  tier={memberTiers?.get(user.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      {detached || farFromBottom ? (
        <Button type="button" className={styles.jump} onClick={jumpToLatest}>
          <Icon name={Icons.ArrowDown} />
          Jump to latest
        </Button>
      ) : null}
    </div>
  );
}
