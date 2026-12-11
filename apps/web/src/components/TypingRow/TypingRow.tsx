import type { TypingUser } from '../../realtime/typing';
import { Avatar } from '../Avatar/Avatar';
import styles from './TypingRow.module.scss';

export type TypingRowProps = {
  user: Pick<TypingUser, 'displayName' | 'avatarUrl'>;
};

export function TypingRow({ user }: TypingRowProps): React.JSX.Element {
  return (
    <div className={styles.row}>
      <div className={styles.avatar}>
        <Avatar
          name={user.displayName}
          src={user.avatarUrl}
          size="md"
          decorative
        />
      </div>
      <div className={styles.content}>
        <span className={styles.name} aria-hidden="true">
          {user.displayName}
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
