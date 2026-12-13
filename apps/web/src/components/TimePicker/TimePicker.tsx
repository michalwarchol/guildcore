import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { parseTimeInput } from '../../events/event-time';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import styles from './TimePicker.module.scss';

export type TimePickerProps = {
  id: string;
  label: string;
  /** `HH:mm` (24-hour), '' for none, or the raw text when it is not a time. */
  value: string;
  onChange: (value: string) => void;
  /** Minutes between suggested times. */
  step?: number;
  disabled?: boolean;
  error?: string;
  ref?: Ref<HTMLInputElement>;
};

/**
 * A combobox: type a time (`20:30`, `2030`, `8pm`) or pick one from the list.
 * Typed text is normalised to `HH:mm` when the field loses focus.
 */
export function TimePicker({
  id,
  label,
  value,
  onChange,
  step = 15,
  disabled = false,
  error,
  ref,
}: TimePickerProps): React.JSX.Element {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const errorId = error ? `${id}-error` : undefined;
  const options = timeOptions(step);

  useEffect(() => {
    setText(value);
  }, [value]);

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
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open || activeIndex < 0) {
      return;
    }
    const option = listRef.current?.children[activeIndex];
    if (option instanceof HTMLElement) {
      option.scrollIntoView?.({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  function openList(): void {
    if (disabled) {
      return;
    }
    setActiveIndex(closestIndex(options, parseTimeInput(text) ?? value));
    setOpen(true);
  }

  function choose(index: number): void {
    const option = options[index];
    if (option === undefined) {
      return;
    }
    setText(option);
    onChange(option);
    setOpen(false);
  }

  function commit(): void {
    const trimmed = text.trim();
    const parsed = parseTimeInput(trimmed);
    const next = parsed ?? trimmed;
    setText(next);
    if (next !== value) {
      onChange(next);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openList();
        return;
      }
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((current) =>
        Math.max(0, Math.min(options.length - 1, current + delta)),
      );
      return;
    }
    if (event.key === 'Enter') {
      if (open && activeIndex >= 0) {
        event.preventDefault();
        choose(activeIndex);
        return;
      }
      // Enter submits the form: normalise what was typed first.
      commit();
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }

  const activeId =
    open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined;

  return (
    <div
      className={styles.root}
      ref={rootRef}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          commit();
        }
      }}
    >
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <div className={styles.control}>
        <span className={styles.icon} aria-hidden="true">
          <Icon name={Icons.Clock} />
        </span>
        <input
          ref={ref}
          id={id}
          className={[styles.input, error ? styles.invalid : '']
            .filter(Boolean)
            .join(' ')}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="HH:MM"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          disabled={disabled}
          value={text}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const match = options.findIndex((option) =>
              option.startsWith(next.trim()),
            );
            setActiveIndex(next.trim() === '' ? -1 : match);
            setOpen(true);
          }}
          onClick={() => {
            if (!open) {
              openList();
            }
          }}
          onKeyDown={onKeyDown}
        />
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className={styles.list}
          hidden={!open}
        >
          {options.map((option, index) => (
            <li
              key={option}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option === value}
              className={[
                styles.option,
                index === activeIndex ? styles.active : '',
              ]
                .filter(Boolean)
                .join(' ')}
              // Keep focus in the input so blur does not commit the old text.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              {option}
            </li>
          ))}
        </ul>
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

function timeOptions(step: number): string[] {
  const safeStep = Math.max(1, Math.min(60, Math.floor(step)));
  const options: string[] = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += safeStep) {
    const hours = Math.floor(minutes / 60);
    options.push(
      `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
    );
  }
  return options;
}

/** The option at or right after `time`, so the list opens near it. */
function closestIndex(options: string[], time: string): number {
  if (!/^\d{2}:\d{2}$/.test(time)) {
    return -1;
  }
  const index = options.findIndex((option) => option >= time);
  return index === -1 ? options.length - 1 : index;
}
