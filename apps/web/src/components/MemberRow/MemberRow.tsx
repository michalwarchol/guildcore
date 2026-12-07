import type { GuildMember } from '../../api/guilds';
import { Avatar } from '../Avatar/Avatar';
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
          decorative
        />
        <div className={styles.text}>
          <span className={styles.name}>{member.displayName}</span>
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
