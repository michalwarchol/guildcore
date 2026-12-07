import { useEffect, useId, useState } from 'react';
import {
  useGuildMembers,
  useRemoveGuildMember,
  type GuildMember,
} from '../../api/guilds';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { MemberRow } from '../MemberRow/MemberRow';
import type { MenuOption } from '../MenuButton/MenuButton';
import styles from './MemberSidebar.module.scss';

type MemberSidebarProps = {
  guildId: string;
};

export function MemberSidebar({
  guildId,
}: MemberSidebarProps): React.JSX.Element {
  const membersQuery = useGuildMembers(guildId);
  const removeMember = useRemoveGuildMember(guildId);
  const [pending, setPending] = useState<GuildMember | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const removeTitleId = useId();
  const list = membersQuery.data;

  useEffect(() => {
    setPending(null);
    setActionError(null);
  }, [guildId]);

  return (
    <aside className={styles.sidebar}>
      <nav className={styles.list} aria-label="Members">
        <h2 className={styles.heading}>Members</h2>
        {actionError ? (
          <p className={styles.alert} role="alert">
            {actionError}
          </p>
        ) : null}
        {membersQuery.isError ? (
          <p className={styles.alert} role="alert">
            Members could not be loaded.
          </p>
        ) : !list ? (
          <p className={styles.status}>Loading members</p>
        ) : list.members.length === 0 ? (
          <p className={styles.status}>No members</p>
        ) : (
          <ul className={styles.members}>
            {list.members.map((member) => (
              <li key={member.id}>
                <MemberRow
                  member={member}
                  options={removeOptions(list, member, setPending)}
                />
              </li>
            ))}
          </ul>
        )}
      </nav>
      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title="Remove from guild"
        titleId={removeTitleId}
      >
        <p className={styles.confirm}>
          Remove {pending?.displayName} from this guild? This cannot be undone.
        </p>
        <div className={styles.confirmActions}>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPending(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={removeMember.isPending}
            onClick={() => {
              if (!pending) {
                return;
              }
              const userId = pending.id;
              setActionError(null);
              removeMember.mutate(userId, {
                onSuccess: () => setPending(null),
                onError: () => {
                  setActionError('That member could not be removed.');
                },
              });
            }}
          >
            Remove from guild
          </Button>
        </div>
      </Dialog>
    </aside>
  );
}

function removeOptions(
  list: { ownerId: string; canManageMembers: boolean },
  member: GuildMember,
  onRemove: (member: GuildMember) => void,
): MenuOption[] | undefined {
  if (!list.canManageMembers || member.id === list.ownerId) {
    return undefined;
  }
  return [
    {
      id: 'remove',
      label: 'Remove from guild',
      variant: 'danger',
      onClick: () => onRemove(member),
    },
  ];
}
