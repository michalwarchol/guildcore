import type { DragEvent, KeyboardEvent } from 'react';
import { SectionMenu } from '../SectionMenu/SectionMenu';
import styles from './SectionHeading.module.scss';

export type SectionHeadingProps = {
  /** Element id of the heading, so the section can be labelled by it. */
  id: string;
  name: string;
  /** Managers can drag the heading, move it with the keyboard and remove it. */
  canManage: boolean;
  onDragStart: (event: DragEvent<HTMLHeadingElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLHeadingElement>) => void;
  onRemove: () => void;
};

/** Name of a channel section in the sidebar, with its actions menu. */
export function SectionHeading({
  id,
  name,
  canManage,
  onDragStart,
  onKeyDown,
  onRemove,
}: SectionHeadingProps): React.JSX.Element {
  return (
    <div className={styles.sectionHeading}>
      <h2
        id={id}
        className={[styles.sectionHeader, canManage ? styles.draggable : '']
          .filter(Boolean)
          .join(' ')}
        draggable={canManage}
        tabIndex={canManage ? 0 : undefined}
        onDragStart={onDragStart}
        onKeyDown={onKeyDown}
      >
        {name}
      </h2>
      {canManage ? (
        <SectionMenu sectionName={name} onRemove={onRemove} />
      ) : null}
    </div>
  );
}
