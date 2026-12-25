import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import styles from './MenuButton.module.scss';

export type MenuOption = {
  id: string | number;
  label: string;
  onClick: (id: string | number) => void;
  variant?: 'default' | 'danger';
  divider?: boolean;
  icon?: Icons;
};

export type MenuTriggerProps = {
  ref: Ref<HTMLButtonElement>;
  'aria-haspopup': 'menu' | 'dialog';
  'aria-expanded': boolean;
  onClick: () => void;
};

export type MenuButtonProps = {
  label: string;
  options: MenuOption[];
  defaultOpen?: boolean;
  /** Replaces the default "more" button. Spread the props onto a button. */
  renderTrigger?: (props: MenuTriggerProps) => ReactNode;
  /**
   * Shown above the menu items, and may hold controls: using them keeps the
   * menu open. Without options it is all there is, and the popup is a dialog.
   */
  header?: ReactNode;
};

export function MenuButton({
  label,
  options,
  defaultOpen = false,
  renderTrigger,
  header,
}: MenuButtonProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(defaultOpen);
  const hasOptions = options.length > 0;

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!open || !button || !menu) {
      return;
    }
    function place(): void {
      if (!button || !menu) {
        return;
      }
      const rect = button.getBoundingClientRect();
      const menuRect = menu.getBoundingClientRect();
      const gap = 4;
      let top = rect.bottom + gap;
      if (top + menuRect.height > window.innerHeight - 8) {
        top = Math.max(8, rect.top - gap - menuRect.height);
      }
      menu.style.top = `${top}px`;
      menu.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, options]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node;
      if (
        rootRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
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

  const triggerProps: MenuTriggerProps = {
    ref: buttonRef,
    'aria-haspopup': hasOptions ? 'menu' : 'dialog',
    'aria-expanded': open,
    onClick: () => setOpen((current) => !current),
  };

  return (
    <div className={styles.root} ref={rootRef}>
      {renderTrigger ? (
        renderTrigger(triggerProps)
      ) : (
        <button
          {...triggerProps}
          type="button"
          className={styles.menuButton}
          aria-label={label}
        >
          <Icon name={Icons.More} />
        </button>
      )}
      {open
        ? createPortal(
            <div
              className={styles.menu}
              ref={menuRef}
              role={hasOptions ? undefined : 'dialog'}
              aria-label={hasOptions ? undefined : label}
            >
              {header ? <div className={styles.header}>{header}</div> : null}
              {hasOptions ? (
                <div className={styles.items} role="menu" aria-label={label}>
                  {options.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={[
                        styles.menuItem,
                        option.variant === 'danger' ? styles.danger : '',
                        option.divider ? styles.divider : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        option.onClick(option.id);
                      }}
                    >
                      {option.icon ? <Icon name={option.icon} /> : null}
                      {option.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
