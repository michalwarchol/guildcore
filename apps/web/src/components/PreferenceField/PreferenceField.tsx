import type { ReactNode } from 'react';
import styles from './PreferenceField.module.scss';

export type PreferenceFieldProps = {
  label: string;
  description: string;
  /** One control, which names itself; the label here is only visual. */
  children: ReactNode;
};

/** A setting on one line: what it does, and its control across from it. */
export function PreferenceField({
  label,
  description,
  children,
}: PreferenceFieldProps): React.JSX.Element {
  return (
    <div className={styles.field}>
      <div className={styles.text}>
        <span className={styles.label}>{label}</span>
        <span className={styles.description}>{description}</span>
      </div>
      {children}
    </div>
  );
}
