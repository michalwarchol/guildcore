import styles from './MentionBar.module.scss';

export type MentionBarProps = {
  count: number;
  onJump: () => void;
};

/** Unread mentions of the reader in this channel, with a way to reach them. */
export function MentionBar({
  count,
  onJump,
}: MentionBarProps): React.JSX.Element {
  return (
    <div className={styles.bar}>
      <span className={styles.count}>
        {count === 1 ? '1 unread mention' : `${count} unread mentions`}
      </span>
      <button type="button" className={styles.jump} onClick={onJump}>
        Jump to mention
      </button>
    </div>
  );
}
