import type { InvitationSummary } from '../../api/invitations';
import { formatMessageTime } from '../MessageRow/format-message-time';
import { Button } from '../Button/Button';
import styles from './InvitationList.module.scss';

type InvitationListProps = {
  invitations: InvitationSummary[];
  currentUserId: string;
  pendingId?: string | null;
  failedId?: string | null;
  onRevoke: (invitationId: string) => void;
};

export function InvitationList({
  invitations,
  currentUserId,
  pendingId = null,
  failedId = null,
  onRevoke,
}: InvitationListProps): React.JSX.Element {
  if (invitations.length === 0) {
    return <p className={styles.empty}>No active invitations.</p>;
  }

  return (
    <ul className={styles.list}>
      {invitations.map((invitation) => {
        const created = formatMessageTime(invitation.createdAt);
        return (
          <li key={invitation.id} className={styles.item}>
            <div>
              <p>
                {invitation.createdBy === currentUserId
                  ? 'You created this link'
                  : 'Created by another member'}
              </p>
              <p className={styles.meta}>Created {created}</p>
              <p className={styles.meta}>
                Expires {formatMessageTime(invitation.expiresAt)}
              </p>
              {failedId === invitation.id ? (
                <p className={styles.alert} role="alert">
                  This invitation could not be revoked.
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={pendingId !== null}
              aria-busy={pendingId === invitation.id}
              aria-label={`Revoke invitation created ${created}`}
              onClick={() => onRevoke(invitation.id)}
            >
              Revoke
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
