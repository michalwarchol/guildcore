import type { SessionSummary } from '../../api/sessions';
import { Button } from '../Button/Button';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { formatMessageTime } from '../MessageRow/format-message-time';
import { describeUserAgent } from './describe-user-agent';
import styles from './SessionList.module.scss';

type SessionListProps = {
  sessions: SessionSummary[];
  pendingId?: string | null;
  failedId?: string | null;
  onRevoke: (sessionId: string) => void;
};

export function SessionList({
  sessions,
  pendingId = null,
  failedId = null,
  onRevoke,
}: SessionListProps): React.JSX.Element {
  return (
    <ul className={styles.list}>
      {sessions.map((session) => {
        const device = describeUserAgent(session.userAgent);
        const lastActive = formatMessageTime(session.lastSeenAt);
        return (
          <li key={session.id} className={styles.item}>
            <span className={styles.icon}>
              <Icon
                name={
                  device.kind === 'mobile' ? Icons.Smartphone : Icons.Monitor
                }
              />
            </span>
            <div className={styles.details}>
              <p className={styles.title}>
                {device.label}
                {session.current ? (
                  <span className={styles.badge}>This device</span>
                ) : null}
              </p>
              <p className={styles.meta}>
                {[
                  session.ip,
                  session.current ? 'Active now' : `Last active ${lastActive}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p className={styles.meta}>
                Signed in {formatMessageTime(session.createdAt)}
              </p>
              {failedId === session.id ? (
                <p className={styles.alert} role="alert">
                  This session could not be signed out.
                </p>
              ) : null}
            </div>
            {session.current ? null : (
              <Button
                type="button"
                variant="outline"
                disabled={pendingId !== null}
                aria-busy={pendingId === session.id}
                aria-label={`Sign out ${device.label}, last active ${lastActive}`}
                onClick={() => onRevoke(session.id)}
              >
                Sign out
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
