import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Message } from '../../api/messages';
import { messageMenuOptions } from '../MessageRow/message-menu';
import { MessageRow } from '../MessageRow/MessageRow';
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
};

export type MessageListProps = {
  messages: Message[];
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  actions?: MessageListActions;
  editingMessageId?: string | null;
};

export function MessageList({
  messages,
  hasOlder,
  loadingOlder,
  onLoadOlder,
  actions,
  editingMessageId = null,
}: MessageListProps): React.JSX.Element {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const loadRequested = useRef(false);
  const pendingPrepend = useRef(false);
  const capturedHeight = useRef(0);
  const grouped = groupMessages(messages);

  useEffect(() => {
    if (!loadingOlder) {
      loadRequested.current = false;
    }
  }, [loadingOlder]);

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
      }
      if (!loadingOlder) {
        pendingPrepend.current = false;
      }
      return;
    }
    if (stickToBottom.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages, loadingOlder]);

  function onScroll(): void {
    const element = scrollerRef.current;
    if (!element) {
      return;
    }
    stickToBottom.current = isNearBottom(
      element.scrollHeight,
      element.scrollTop,
      element.clientHeight,
    );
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
      <div className={styles.stack}>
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
              editing={item.message.id === editingMessageId}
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
      </div>
    </div>
  );
}
