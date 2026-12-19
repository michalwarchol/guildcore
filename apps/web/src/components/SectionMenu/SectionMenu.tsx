import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import styles from './SectionMenu.module.scss';

export type SectionMenuProps = {
  sectionName: string;
  onRemove: () => void;
};

/** Actions button of a channel section, with its popup menu. */
export function SectionMenu({
  sectionName,
  onRemove,
}: SectionMenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      if (rootRef.current?.contains(event.target as Node)) {
        return;
      }
      setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef}>
      <button
        type="button"
        className={styles.menuButton}
        aria-label={`Actions for ${sectionName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name={Icons.More} />
      </button>
      {open ? (
        <div className={styles.menu} role="menu">
          <button
            type="button"
            className={[styles.menuItem, styles.danger].join(' ')}
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onRemove();
            }}
          >
            Remove
          </button>
        </div>
      ) : null}
    </div>
  );
}
