import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react';
import styles from './EmojiSelect.module.scss';

export const EMOJI_COLUMNS = 6;

export const CHANNEL_EMOJIS = [
  '💬',
  '🎮',
  '🎧',
  '⚔️',
  '🔥',
  '🎯',
  '🏆',
  '🎲',
  '📣',
  '📝',
  '🎵',
  '🗡️',
  '🏹',
  '🛡️',
  '💀',
  '🐉',
  '👾',
  '⭐',
] as const;

type EmojiSelectProps = {
  id: string;
  label: string;
  value: string;
  onChange: (emoji: string) => void;
  disabled?: boolean;
  error?: string;
  ref?: Ref<HTMLButtonElement>;
};

export function EmojiSelect({
  id,
  label,
  value,
  onChange,
  disabled = false,
  error,
  ref,
}: EmojiSelectProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const wasOpen = useRef(false);
  const listId = useId();
  const errorId = error ? `${id}-error` : undefined;
  const selectedIndex = Math.max(
    0,
    CHANNEL_EMOJIS.findIndex((emoji) => emoji === value),
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      optionRefs.current[activeIndex]?.focus();
    }
  }, [activeIndex, open]);

  useEffect(() => {
    if (wasOpen.current && !open) {
      triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  function openGrid(): void {
    if (disabled) {
      return;
    }
    setActiveIndex(selectedIndex);
    setOpen(true);
  }

  function closeGrid(): void {
    setOpen(false);
  }

  function choose(index: number): void {
    const emoji = CHANNEL_EMOJIS[index];
    if (!emoji) {
      return;
    }
    onChange(emoji);
    closeGrid();
  }

  function moveActive(index: number): void {
    const last = CHANNEL_EMOJIS.length - 1;
    setActiveIndex(Math.max(0, Math.min(last, index)));
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (disabled) {
      return;
    }
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      openGrid();
    }
  }

  function onListKeyDown(event: KeyboardEvent<HTMLUListElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeGrid();
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveActive(activeIndex + 1);
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveActive(activeIndex - 1);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(activeIndex + EMOJI_COLUMNS);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(activeIndex - EMOJI_COLUMNS);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      moveActive(0);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      moveActive(CHANNEL_EMOJIS.length - 1);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(activeIndex);
    }
  }

  return (
    <div className={styles.field} ref={rootRef}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.control}>
        <button
          ref={(node) => {
            triggerRef.current = node;
            assignRef(ref, node);
          }}
          id={id}
          type="button"
          className={[styles.trigger, error ? styles.invalid : '']
            .filter(Boolean)
            .join(' ')}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          aria-label={value ? `${label}: ${value}` : label}
          onClick={() => {
            if (open) {
              closeGrid();
            } else {
              openGrid();
            }
          }}
          onKeyDown={onTriggerKeyDown}
        >
          {value ? <span className={styles.emoji}>{value}</span> : null}
        </button>
        {open ? (
          <ul
            id={listId}
            role="listbox"
            aria-labelledby={id}
            className={styles.grid}
            tabIndex={-1}
            onKeyDown={onListKeyDown}
          >
            {CHANNEL_EMOJIS.map((emoji, index) => (
              <li
                key={emoji}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                role="option"
                aria-selected={emoji === value}
                tabIndex={index === activeIndex ? 0 : -1}
                className={styles.option}
                onClick={() => {
                  choose(index);
                }}
              >
                {emoji}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {error ? (
        <p className={styles.error} id={errorId}>
          <span className={styles.marker} aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

function assignRef(
  ref: Ref<HTMLButtonElement> | undefined,
  node: HTMLButtonElement | null,
): void {
  if (typeof ref === 'function') {
    ref(node);
  } else if (ref) {
    ref.current = node;
  }
}
