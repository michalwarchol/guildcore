import { useEffect } from 'react';
import styles from './Alert.module.scss';

const DISMISS_AFTER_MS = 4000;

export type AlertVariant = 'info' | 'danger';

export function Alert({
  message,
  variant = 'info',
  onDismiss,
}: {
  message: string;
  variant?: AlertVariant;
  onDismiss: () => void;
}): React.JSX.Element {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, DISMISS_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <div
      className={[styles.alert, styles[variant]].join(' ')}
      role={variant === 'danger' ? 'alert' : 'status'}
    >
      <p className={styles.message}>{message}</p>
      <button type="button" className={styles.dismiss} onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}
