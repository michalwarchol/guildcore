import { useCallback, useId, type Ref } from 'react';
import { parseDateValue } from '../../events/event-time';
import { Calendar } from '../Calendar/Calendar';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import styles from './DatePicker.module.scss';
import { usePopover } from './use-popover';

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
  const { open, showCount, show, hide, rootRef, triggerRef } = usePopover();
  const labelId = useId();
  const valueId = useId();
  const popoverId = useId();
  const errorId = error ? `${id}-error` : undefined;
  const selected = parseDateValue(value);
  const setTriggerRef = useCallback(
    (node: HTMLButtonElement | null) => {
      triggerRef.current = node;
      assignRef(ref, node);
    },
    [ref, triggerRef],
  );

  function openCalendar(): void {
    if (!disabled) {
      show();
    }
  }

  function choose(day: string): void {
    onChange(day);
    hide();
  }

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
          ref={setTriggerRef}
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
          onClick={() => (open ? hide() : openCalendar())}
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
                hide();
              }
            }}
          >
            <Calendar
              key={showCount}
              value={value}
              min={min}
              locale={locale}
              onSelect={choose}
            />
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
