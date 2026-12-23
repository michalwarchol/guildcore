import { useId, type ReactNode } from 'react';
import styles from './SettingsSection.module.scss';

export type SettingsSectionProps = {
  title: string;
  /** Shown across from the title. */
  action?: ReactNode;
  /** Sets apart actions that cannot be undone. */
  danger?: boolean;
  children: ReactNode;
};

/** A titled part of a settings page, exposed as a region named by its title. */
export function SettingsSection({
  title,
  action,
  danger = false,
  children,
}: SettingsSectionProps): React.JSX.Element {
  const titleId = useId();
  return (
    <section
      className={[styles.section, danger ? styles.danger : '']
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={titleId}
    >
      <div className={styles.header}>
        <h2 id={titleId}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
