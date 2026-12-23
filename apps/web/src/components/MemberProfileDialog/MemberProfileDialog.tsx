import { useId } from 'react';
import { MEMBER_TIER_LABELS, type GuildMember } from '../../api/guilds';
import { useMemberSteamProfile } from '../../api/steam';
import { Avatar } from '../Avatar/Avatar';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import { MemberName } from '../MemberName/MemberName';
import { MemberSteamProfile } from '../MemberSteamProfile/MemberSteamProfile';
import styles from './MemberProfileDialog.module.scss';

type MemberProfileDialogProps = {
  member: GuildMember | null;
  currentUserId: string | undefined;
  onClose: () => void;
};

/** A member's profile, with their Steam account when they show it. */
export function MemberProfileDialog({
  member,
  currentUserId,
  onClose,
}: MemberProfileDialogProps): React.JSX.Element {
  const titleId = useId();
  const steamTitleId = useId();
  const steamQuery = useMemberSteamProfile(member?.id ?? '', member !== null);

  return (
    <Dialog
      open={member !== null}
      onClose={onClose}
      title={member?.displayName ?? 'Member'}
      titleId={titleId}
    >
      {member ? (
        <div className={styles.body}>
          <div className={styles.identity}>
            <Avatar
              name={member.displayName}
              src={member.avatarUrl}
              size="lg"
              tier={member.tier}
              decorative
            />
            <div className={styles.identityText}>
              <MemberName className={styles.name} tier={member.tier}>
                {member.displayName}
              </MemberName>
              <span className={styles.meta}>
                {`@${member.username} · ${MEMBER_TIER_LABELS[member.tier]}`}
              </span>
            </div>
          </div>
          {steamQuery.isPending ? (
            <p className={styles.status}>
              <LoadingIndicator label="Loading Steam profile" />
            </p>
          ) : steamQuery.isError ? (
            <p className={styles.status}>
              The Steam profile could not be loaded.
            </p>
          ) : steamQuery.data ? (
            <section className={styles.steam} aria-labelledby={steamTitleId}>
              <h3 id={steamTitleId}>Steam</h3>
              <MemberSteamProfile
                data={steamQuery.data}
                self={member.id === currentUserId}
              />
            </section>
          ) : null}
          <div className={styles.actions}>
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
