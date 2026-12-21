import type { GuildMember } from '../../api/guilds';
import { Avatar } from '../Avatar/Avatar';
import { MemberName } from '../MemberName/MemberName';
import { MenuButton, type MenuOption } from '../MenuButton/MenuButton';
import { NowPlaying } from '../NowPlaying/NowPlaying';
import styles from './MemberRow.module.scss';

export type MemberRowProps = {
  member: GuildMember;
  options?: MenuOption[];
  /** The Steam game the member is playing, if they show it. */
  playing?: string | null;
  onOpenProfile?: () => void;
  /** Dims the member, who has no open connection. */
  offline?: boolean;
};

export function MemberRow({
  member,
  options,
  playing,
  onOpenProfile,
  offline = false,
}: MemberRowProps): React.JSX.Element {
  const identity = (
    <>
      <Avatar
        name={member.displayName}
        src={member.avatarUrl}
        size="md"
        tier={member.tier}
        decorative
      />
      <span className={styles.text}>
        <MemberName className={styles.name} tier={member.tier}>
          {member.displayName}
        </MemberName>
        {playing ? (
          <NowPlaying game={playing} />
        ) : (
          <span className={styles.username}>{member.username}</span>
        )}
      </span>
    </>
  );

  return (
    <div
      className={[styles.row, offline ? styles.offline : '']
        .filter(Boolean)
        .join(' ')}
      data-presence={offline ? 'offline' : 'online'}
    >
      {onOpenProfile ? (
        <button
          type="button"
          className={[styles.identity, styles.identityButton].join(' ')}
          aria-haspopup="dialog"
          onClick={onOpenProfile}
        >
          {identity}
        </button>
      ) : (
        <div className={styles.identity}>{identity}</div>
      )}
      {options && options.length > 0 ? (
        <div className={styles.actions}>
          <MenuButton
            label={`Actions for ${member.displayName}`}
            options={options}
          />
        </div>
      ) : null}
    </div>
  );
}
