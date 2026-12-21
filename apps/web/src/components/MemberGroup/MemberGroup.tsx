import { useId, useState, type ReactNode } from 'react';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import styles from './MemberGroup.module.scss';

export type MemberGroupProps = {
  title: string;
  count: number;
  children: ReactNode;
  defaultExpanded?: boolean;
};

export function MemberGroup({
  title,
  count,
  children,
  defaultExpanded = true,
}: MemberGroupProps): React.JSX.Element {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const listId = useId();

  return (
    <section className={styles.group} aria-label={title}>
      <h3 className={styles.heading}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
        >
          <span
            className={[styles.chevron, expanded ? styles.open : '']
              .filter(Boolean)
              .join(' ')}
          >
            <Icon name={Icons.ChevronRight} />
          </span>
          {title} — {count}
        </button>
      </h3>
      <ul id={listId} className={styles.members} hidden={!expanded}>
        {children}
      </ul>
    </section>
  );
}
