import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { parseDateValue, toDateValue } from '../../events/event-time';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import styles from './DatePicker.module.scss';

export type DatePickerProps = {
  id: string;
  label: string;
  /** `YYYY-MM-DD`, or '' for no date. */
  value: string;
  onChange: (value: string) => void;
  /** Earliest day that can be picked, `YYYY-MM-DD`. */
  min?: string;
  disabled?: boolean;
  error?: string;
  placeholder?: string;
  locale?: string;
  ref?: Ref<HTMLButtonElement>;
};

const DAYS_SHOWN = 42;

export function DatePicker({
  id,
  label,
  value,
  onChange,
  min,
  disabled = false,
  error,
  placeholder = 'Choose a date',
  locale,
  ref,
}: DatePickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<Date>(() => startOfToday());
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dayRefs = useRef(new Map<string, HTMLButtonElement>());
  const wasOpen = useRef(false);
  const labelId = useId();
  const valueId = useId();
  const monthId = useId();
  const popoverId = useId();
  const errorId = error ? `${id}-error` : undefined;
  const selected = parseDateValue(value);
  const minDate = min ? parseDateValue(min) : null;
  const today = startOfToday();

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
    if (open) {
      dayRefs.current.get(toDateValue(active))?.focus();
    }
  }, [active, open]);

  useEffect(() => {
    if (wasOpen.current && !open) {
      triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  function isDisabledDay(day: Date): boolean {
    return minDate !== null && day < minDate;
  }

  function openCalendar(): void {
    if (disabled) {
      return;
    }
    const start = selected ?? (minDate && minDate > today ? minDate : today);
    setActive(start);
    setOpen(true);
  }

  function choose(day: Date): void {
    if (isDisabledDay(day)) {
      return;
    }
    onChange(toDateValue(day));
    setOpen(false);
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLTableElement>): void {
    const next = keyTarget(event, active);
    if (next) {
      event.preventDefault();
      setActive(next);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(active);
    }
  }

  const monthStart = new Date(active.getFullYear(), active.getMonth(), 1);
  const gridStart = addDays(monthStart, -mondayIndex(monthStart));
  const days = Array.from({ length: DAYS_SHOWN }, (_, index) =>
    addDays(gridStart, index),
  );
  const weeks = Array.from({ length: DAYS_SHOWN / 7 }, (_, week) =>
    days.slice(week * 7, week * 7 + 7),
  );
  const weekdayNames = days.slice(0, 7).map((day) => ({
    short: new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(day),
    long: new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(day),
  }));
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(monthStart);
  const dayLabel = new Intl.DateTimeFormat(locale, { dateStyle: 'full' });
  const shown = selected
    ? new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(selected)
    : placeholder;

  return (
    <div className={styles.root} ref={rootRef}>
      <span className={styles.label} id={labelId}>
        {label}
      </span>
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
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          onClick={() => (open ? setOpen(false) : openCalendar())}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              openCalendar();
            }
          }}
        >
          <Icon name={Icons.Calendar} />
          <span
            id={valueId}
            className={selected ? styles.value : styles.placeholder}
          >
            {shown}
          </span>
        </button>
        {open ? (
          <div
            id={popoverId}
            className={styles.popover}
            role="dialog"
            aria-label={`Choose ${label.toLowerCase()}`}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                // Keep the Escape inside: the modal around us must stay open.
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
              }
            }}
          >
            <div className={styles.header}>
              <button
                type="button"
                className={styles.nav}
                aria-label="Previous month"
                onClick={() => setActive(addMonths(active, -1))}
              >
                <Icon name={Icons.ChevronLeft} />
              </button>
              <span id={monthId} className={styles.month} aria-live="polite">
                {monthLabel}
              </span>
              <button
                type="button"
                className={styles.nav}
                aria-label="Next month"
                onClick={() => setActive(addMonths(active, 1))}
              >
                <Icon name={Icons.ChevronRight} />
              </button>
            </div>
            <table
              className={styles.grid}
              role="grid"
              aria-labelledby={monthId}
              onKeyDown={onGridKeyDown}
            >
              <thead>
                <tr>
                  {weekdayNames.map((name) => (
                    <th key={name.long} scope="col" abbr={name.long}>
                      {name.short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <tr key={toDateValue(week[0])}>
                    {week.map((day) => {
                      const key = toDateValue(day);
                      const isSelected =
                        selected !== null && sameDay(day, selected);
                      const dayDisabled = isDisabledDay(day);
                      return (
                        <td
                          key={key}
                          role="gridcell"
                          aria-selected={isSelected}
                        >
                          <button
                            ref={(node) => {
                              if (node) {
                                dayRefs.current.set(key, node);
                              } else {
                                dayRefs.current.delete(key);
                              }
                            }}
                            type="button"
                            className={[
                              styles.day,
                              day.getMonth() !== active.getMonth()
                                ? styles.outside
                                : '',
                              isSelected ? styles.selected : '',
                              sameDay(day, today) ? styles.today : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            tabIndex={sameDay(day, active) ? 0 : -1}
                            aria-label={dayLabel.format(day)}
                            aria-disabled={dayDisabled ? true : undefined}
                            aria-current={
                              sameDay(day, today) ? 'date' : undefined
                            }
                            onClick={() => {
                              setActive(day);
                              choose(day);
                            }}
                          >
                            {day.getDate()}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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

function keyTarget(event: KeyboardEvent, active: Date): Date | null {
  switch (event.key) {
    case 'ArrowLeft':
      return addDays(active, -1);
    case 'ArrowRight':
      return addDays(active, 1);
    case 'ArrowUp':
      return addDays(active, -7);
    case 'ArrowDown':
      return addDays(active, 7);
    case 'Home':
      return addDays(active, -mondayIndex(active));
    case 'End':
      return addDays(active, 6 - mondayIndex(active));
    case 'PageUp':
      return addMonths(active, event.shiftKey ? -12 : -1);
    case 'PageDown':
      return addMonths(active, event.shiftKey ? 12 : 1);
    default:
      return null;
  }
}

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Same day of month in another month, clamped to that month's last day. */
function addMonths(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return target;
}

/** Weeks start on Monday. */
function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function sameDay(a: Date, b: Date): boolean {
  return toDateValue(a) === toDateValue(b);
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
