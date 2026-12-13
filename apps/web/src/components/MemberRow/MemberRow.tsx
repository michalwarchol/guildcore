import type { GuildMember } from '../../api/guilds';
import { Avatar } from '../Avatar/Avatar';
import { MemberName } from '../MemberName/MemberName';
import { MenuButton, type MenuOption } from '../MenuButton/MenuButton';
import styles from './MemberRow.module.scss';

export type MemberRowProps = {
  member: GuildMember;
  options?: MenuOption[];
};

export function MemberRow({
  member,
  options,
}: MemberRowProps): React.JSX.Element {
  return (
    <div className={styles.row}>
      <div className={styles.identity}>
        <Avatar
          name={member.displayName}
          src={member.avatarUrl}
          size="md"
          tier={member.tier}
          decorative
        />
        <div className={styles.text}>
          <MemberName className={styles.name} tier={member.tier}>
            {member.displayName}
          </MemberName>
          <span className={styles.username}>{member.username}</span>
        </div>
      </div>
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
