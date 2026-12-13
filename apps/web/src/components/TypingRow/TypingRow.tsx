import type { MemberTier } from '../../api/guilds';
import type { TypingUser } from '../../realtime/typing';
import { Avatar } from '../Avatar/Avatar';
import { MemberName } from '../MemberName/MemberName';
import styles from './TypingRow.module.scss';

export type TypingRowProps = {
  user: Pick<TypingUser, 'displayName' | 'avatarUrl'>;
  tier?: MemberTier;
};

export function TypingRow({ user, tier }: TypingRowProps): React.JSX.Element {
  return (
    <div className={styles.row}>
      <div className={styles.avatar}>
        <Avatar
          name={user.displayName}
          src={user.avatarUrl}
          size="md"
          tier={tier}
          decorative
        />
      </div>
      <div className={styles.content}>
        <span className={styles.name} aria-hidden="true">
          <MemberName tier={tier}>{user.displayName}</MemberName>
        </span>
        <span className={styles.dots} aria-hidden="true">
          <span className={styles.dot} />
          <span className={styles.dot} />
          <span className={styles.dot} />
        </span>
        <span className={styles.srOnly}>{`${user.displayName} is typing`}</span>
      </div>
    </div>
  );
}
