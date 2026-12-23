import { useEffect, useId, useRef } from 'react';
import type { AppNotification } from '../../api/notifications';
import { Button } from '../Button/Button';
import { IconButton } from '../IconButton/IconButton';
import { Icons } from '../Icons/Icons';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import { NotificationRow } from '../NotificationRow/NotificationRow';
import styles from './NotificationsMenu.module.scss';

/** Counts above this show as "99+". */
const BADGE_MAX = 99;

export type NotificationsMenuProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Newest first; undefined until loaded. */
  notifications?: AppNotification[];
  unreadCount: number;
  /** Entries to show as new although they may already be read. */
  highlightedIds?: ReadonlySet<string>;
  loading?: boolean;
  error?: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  /** Takes the user to the entry; the panel closes first. */
  onSelect: (notification: AppNotification) => void;
};

/** The header's bell button and the list of notifications it opens. */
export function NotificationsMenu({
  open,
  onOpenChange,
  notifications,
  unreadCount,
  highlightedIds,
  loading = false,
  error = false,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onSelect,
}: NotificationsMenuProps): React.JSX.Element {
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

  const label =
    unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';

  return (
    <div className={styles.root} ref={rootRef}>
      <IconButton
        ref={triggerRef}
        icon={Icons.Bell}
        variant="outline"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => onOpenChange(!open)}
      />
      {unreadCount > 0 ? (
        <span className={styles.badge} aria-hidden="true">
          {unreadCount > BADGE_MAX ? `${BADGE_MAX}+` : unreadCount}
        </span>
      ) : null}
      {open ? (
        <div
          id={panelId}
          className={styles.panel}
          role="dialog"
          aria-labelledby={titleId}
        >
          <h2 id={titleId} className={styles.title}>
            Notifications
          </h2>
          <PanelBody
            notifications={notifications}
            highlightedIds={highlightedIds}
            loading={loading}
            error={error}
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={onLoadMore}
            onSelect={(notification) => {
              onOpenChange(false);
              onSelect(notification);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

type PanelBodyProps = Pick<
  NotificationsMenuProps,
  | 'notifications'
  | 'highlightedIds'
  | 'loading'
  | 'error'
  | 'hasMore'
  | 'loadingMore'
  | 'onLoadMore'
  | 'onSelect'
>;

function PanelBody({
  notifications,
  highlightedIds,
  loading,
  error,
  hasMore,
  loadingMore,
  onLoadMore,
  onSelect,
}: PanelBodyProps): React.JSX.Element {
  if (error) {
    return (
      <p className={styles.error} role="alert">
        Notifications could not be loaded.
      </p>
    );
  }
  if (loading || !notifications) {
    return (
      <p className={styles.status}>
        <LoadingIndicator label="Loading notifications" />
      </p>
    );
  }
  if (notifications.length === 0) {
    return <p className={styles.status}>You have no notifications yet.</p>;
  }
  return (
    <div className={styles.scroll}>
      <ul className={styles.list}>
        {notifications.map((notification) => (
          <li key={notification.id}>
            <NotificationRow
              notification={notification}
              unread={
                !notification.read ||
                (highlightedIds?.has(notification.id) ?? false)
              }
              onSelect={onSelect}
            />
          </li>
        ))}
      </ul>
      {hasMore && onLoadMore ? (
        <div className={styles.more}>
          <Button
            type="button"
            variant="outline"
            disabled={loadingMore}
            aria-busy={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore ? (
              <LoadingIndicator size="sm" label="Loading" />
            ) : (
              'Show older'
            )}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
