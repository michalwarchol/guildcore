import type { AuthActivity, AuthActivityAction } from '../../api/sessions';
import { formatMessageTime } from '../MessageRow/format-message-time';
import styles from './ActivityList.module.scss';

const ACTION_LABELS: Record<AuthActivityAction, string> = {
  register: 'Account created',
  login_success: 'Signed in',
  login_failure: 'Failed sign-in attempt',
  logout: 'Signed out',
  profile_update: 'Profile updated',
  password_change: 'Password changed',
  session_revoke: 'Signed out other sessions',
  email_change: 'Email changed',
  username_change: 'Username changed',
  account_delete: 'Account deleted',
  steam_link: 'Steam connected',
  steam_unlink: 'Steam disconnected',
  steam_login: 'Signed in with Steam',
};

type ActivityListProps = {
  events: AuthActivity[];
};

export function ActivityList({ events }: ActivityListProps): React.JSX.Element {
  if (events.length === 0) {
    return <p className={styles.empty}>No recent activity.</p>;
  }

  return (
    <ul className={styles.list}>
      {events.map((event) => (
        <li key={event.id} className={styles.item}>
          <span
            className={[
              styles.action,
              event.action === 'login_failure' ? styles.warning : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {ACTION_LABELS[event.action] ?? event.action}
          </span>
          <span className={styles.meta}>
            {[event.ip, formatMessageTime(event.createdAt)]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </li>
      ))}
    </ul>
  );
}
