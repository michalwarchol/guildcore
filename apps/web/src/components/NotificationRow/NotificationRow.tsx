import {
  isNavigable,
  notificationPlace,
  notificationText,
  type AppNotification,
} from '../../api/notifications';
import { Avatar } from '../Avatar/Avatar';
import { formatMessageTime } from '../MessageRow/format-message-time';
import styles from './NotificationRow.module.scss';

export type NotificationRowProps = {
  notification: AppNotification;
  /** Shown as new; may stay set after the server has it read. */
  unread?: boolean;
  /** Called for entries that lead somewhere; others are plain text. */
  onSelect?: (notification: AppNotification) => void;
};

/** One entry in the notification list. */
export function NotificationRow({
  notification,
  unread = !notification.read,
  onSelect,
}: NotificationRowProps): React.JSX.Element {
  const text = notificationText(notification);
  const avatarName =
    notification.type === 'guild_joined'
      ? notification.data.guildName
      : notification.data.actorName;
  const content = (
    <>
      <Avatar name={avatarName} size="sm" decorative />
      <span className={styles.body}>
        <span className={styles.text}>{text}</span>
        <span className={styles.meta}>
          <span className={styles.place}>
            {notificationPlace(notification)}
          </span>
          <time className={styles.time} dateTime={notification.createdAt}>
            {formatMessageTime(notification.createdAt)}
          </time>
        </span>
      </span>
      {unread ? (
        <span className={styles.dot} role="img" aria-label="Unread" />
      ) : null}
    </>
  );
  const className = [styles.row, unread ? styles.unread : '']
    .filter(Boolean)
    .join(' ');

  if (onSelect && isNavigable(notification)) {
    return (
      <button
        type="button"
        className={`${className} ${styles.action}`}
        onClick={() => onSelect(notification)}
      >
        {content}
      </button>
    );
  }
  return <div className={className}>{content}</div>;
}
