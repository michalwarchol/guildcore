import { useEffect, useRef, useState } from 'react';
import {
  allNotifications,
  unreadNotificationCount,
  useMarkNotificationsRead,
  useNotifications,
  type AppNotification,
} from '../../api/notifications';
import { NotificationsMenu } from './NotificationsMenu';

const none: ReadonlySet<string> = new Set();

export type LiveNotificationsMenuProps = {
  /** Off until the user is known. */
  enabled: boolean;
  onOpenNotification: (notification: AppNotification) => void;
};

/**
 * The notification menu wired to the server. While it is open, everything
 * it shows counts as seen: unread entries are marked read right away but
 * stay highlighted until it closes.
 */
export function LiveNotificationsMenu({
  enabled,
  onOpenNotification,
}: LiveNotificationsMenuProps): React.JSX.Element {
  const query = useNotifications(enabled);
  const markRead = useMarkNotificationsRead();
  const { mutate: markReadThrough } = markRead;
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<ReadonlySet<string>>(none);
  // Never asks twice for the same id, so a failing request cannot loop.
  const lastMarked = useRef<string | null>(null);
  const notifications = query.data ? allNotifications(query.data) : undefined;

  useEffect(() => {
    if (!open || !notifications) {
      return;
    }
    const unread = notifications.filter((entry) => !entry.read);
    const newest = notifications[0];
    if (unread.length === 0 || !newest || lastMarked.current === newest.id) {
      return;
    }
    lastMarked.current = newest.id;
    setHighlighted(
      (current) => new Set([...current, ...unread.map((entry) => entry.id)]),
    );
    markReadThrough(newest.id);
  }, [open, notifications, markReadThrough]);

  function changeOpen(next: boolean): void {
    setOpen(next);
    if (!next) {
      setHighlighted(none);
    }
  }

  return (
    <NotificationsMenu
      open={open}
      onOpenChange={changeOpen}
      notifications={notifications}
      unreadCount={unreadNotificationCount(query.data)}
      highlightedIds={highlighted}
      loading={query.isPending}
      error={query.isError}
      hasMore={query.hasNextPage}
      loadingMore={query.isFetchingNextPage}
      onLoadMore={() => {
        void query.fetchNextPage();
      }}
      onSelect={onOpenNotification}
    />
  );
}
