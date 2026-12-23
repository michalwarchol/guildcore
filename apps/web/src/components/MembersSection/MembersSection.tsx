import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useCurrentUser } from '../../api/auth';
import {
  MEMBER_TIER_LABELS,
  canAssignTier,
  useGuildMembers,
  useRemoveGuildMember,
  useSetMemberTier,
  type GuildMember,
  type GuildMemberList,
  type MemberTier,
} from '../../api/guilds';
import { useGuildSteamActivity } from '../../api/steam';
import { useGuildPresence } from '../../realtime/use-guild-presence';
import { Alert, type AlertVariant } from '../Alert/Alert';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import { MemberGroup } from '../MemberGroup/MemberGroup';
import { MemberProfileDialog } from '../MemberProfileDialog/MemberProfileDialog';
import { MemberRow } from '../MemberRow/MemberRow';
import type { MenuOption } from '../MenuButton/MenuButton';
import styles from './MembersSection.module.scss';

type MembersSectionProps = {
  guildId: string;
};

export function MembersSection({
  guildId,
}: MembersSectionProps): React.JSX.Element {
  const membersQuery = useGuildMembers(guildId);
  const removeMember = useRemoveGuildMember(guildId);
  const setMemberTier = useSetMemberTier(guildId);
  const currentUser = useCurrentUser();
  const steamActivity = useGuildSteamActivity(guildId);
  useGuildPresence(guildId);
  const [pending, setPending] = useState<GuildMember | null>(null);
  const [profileMember, setProfileMember] = useState<GuildMember | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    message: string;
    variant: AlertVariant;
  } | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const removeTitleId = useId();
  const list = membersQuery.data;
  const playingByUser = useMemo(
    () =>
      new Map(
        (steamActivity.data?.members ?? []).map((entry) => [
          entry.userId,
          entry.playing?.name ?? null,
        ]),
      ),
    [steamActivity.data],
  );

  useEffect(() => {
    setPending(null);
    setProfileMember(null);
    setActionError(null);
    setNotice(null);
  }, [guildId]);

  const changeTier = (member: GuildMember, tier: MemberTier): void => {
    setNotice(null);
    setMemberTier.mutate(
      { userId: member.id, tier },
      {
        onSuccess: () =>
          setNotice({
            message: `${member.displayName} is now a ${MEMBER_TIER_LABELS[tier]}.`,
            variant: 'info',
          }),
        onError: () =>
          setNotice({
            message: `${member.displayName}'s role could not be changed.`,
            variant: 'danger',
          }),
      },
    );
  };

  return (
    <div className={styles.section}>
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
          <p className={styles.status}>
            <LoadingIndicator label="Loading members" />
          </p>
        ) : (
          (['online', 'offline'] as const).map((presence) => (
            <MemberGroup
              key={presence}
              title={presence === 'online' ? 'Online' : 'Offline'}
              count={list[presence].length}
            >
              {list[presence].map((member) => (
                <li key={member.id}>
                  <MemberRow
                    member={member}
                    offline={presence === 'offline'}
                    playing={playingByUser.get(member.id)}
                    onOpenProfile={() => setProfileMember(member)}
                    options={memberOptions(list, member, currentUser.data?.id, {
                      onRemove: setPending,
                      onChangeTier: changeTier,
                      tierPending: setMemberTier.isPending,
                    })}
                  />
                </li>
              ))}
            </MemberGroup>
          ))
        )}
      </nav>
      {notice ? (
        <Alert
          message={notice.message}
          variant={notice.variant}
          onDismiss={dismissNotice}
        />
      ) : null}
      <MemberProfileDialog
        member={profileMember}
        currentUserId={currentUser.data?.id}
        onClose={() => setProfileMember(null)}
      />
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
    </div>
  );
}

const TIER_OPTIONS: ReadonlyArray<{
  label: string;
  from: MemberTier;
  to: MemberTier;
}> = [
  { label: 'Promote to Admin', from: 'member', to: 'administrator' },
  { label: 'Promote to Mod', from: 'member', to: 'moderator' },
  { label: 'Promote to Admin', from: 'moderator', to: 'administrator' },
  { label: 'Relegate to Member', from: 'moderator', to: 'member' },
  { label: 'Relegate to Mod', from: 'administrator', to: 'moderator' },
  { label: 'Relegate to Member', from: 'administrator', to: 'member' },
];

type MemberHandlers = {
  onRemove: (member: GuildMember) => void;
  onChangeTier: (member: GuildMember, tier: MemberTier) => void;
  tierPending: boolean;
};

function memberOptions(
  list: GuildMemberList,
  member: GuildMember,
  currentUserId: string | undefined,
  { onRemove, onChangeTier, tierPending }: MemberHandlers,
): MenuOption[] | undefined {
  if (member.id === list.ownerId) {
    return undefined;
  }
  const options: MenuOption[] = [];
  if (currentUserId !== undefined && member.id !== currentUserId) {
    for (const option of TIER_OPTIONS) {
      if (
        option.from === member.tier &&
        canAssignTier(list.viewerTier, member.tier, option.to)
      ) {
        options.push({
          id: `tier-${option.to}`,
          label: option.label,
          onClick: () => {
            if (!tierPending) {
              onChangeTier(member, option.to);
            }
          },
        });
      }
    }
  }
  if (list.canManageMembers) {
    const last = options.at(-1);
    if (last) {
      options[options.length - 1] = { ...last, divider: true };
    }
    options.push({
      id: 'remove',
      label: 'Remove from guild',
      variant: 'danger',
      onClick: () => onRemove(member),
    });
  }
  return options.length > 0 ? options : undefined;
}
