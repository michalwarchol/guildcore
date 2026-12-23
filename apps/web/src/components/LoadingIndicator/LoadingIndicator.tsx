import styles from './LoadingIndicator.module.scss';

export type LoadingIndicatorProps = {
  /** What is loading. Read by screen readers, and shown when motion is reduced. */
  label: string;
  /** `sm` follows the surrounding text, for use inside buttons. */
  size?: 'sm' | 'md';
};

/** A spinning wheel. With reduced motion it stands still beside its label. */
export function LoadingIndicator({
  label,
  size = 'md',
}: LoadingIndicatorProps): React.JSX.Element {
  return (
    <span className={styles.root}>
      <span className={`${styles.wheel} ${styles[size]}`} aria-hidden="true" />
      <span className={styles.label}>{label}</span>
    </span>
  );
}
