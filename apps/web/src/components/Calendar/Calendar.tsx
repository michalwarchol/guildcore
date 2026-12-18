import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { parseDateValue, toDateValue } from '../../events/event-time';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import {
  addMonths,
  buildMonth,
  initialDay,
  keyTarget,
  startOfToday,
  weekdayNames,
} from './Calendar.utils';
import styles from './Calendar.module.scss';

export type CalendarProps = {
  /** `YYYY-MM-DD`, or '' for no date. */
  value: string;
  /** Earliest day that can be picked, `YYYY-MM-DD`. */
  min?: string;
  locale?: string;
  onSelect: (value: string) => void;
};

/** A month grid that opens on the selected day and moves with the keyboard. */
export function Calendar({
  value,
  min,
  locale,
  onSelect,
}: CalendarProps): React.JSX.Element {
  const selected = parseDateValue(value);
  const minDate = min ? parseDateValue(min) : null;
  const today = startOfToday();
  const [active, setActive] = useState(() =>
    initialDay(selected, minDate, today),
  );
  const gridRef = useRef<HTMLTableElement>(null);
  const monthId = useId();
  const year = active.getFullYear();
  const monthIndex = active.getMonth();
  const month = useMemo(
    () => buildMonth(year, monthIndex, locale),
    [year, monthIndex, locale],
  );
  const weekdays = useMemo(() => weekdayNames(locale), [locale]);
  const activeValue = toDateValue(active);
  const selectedValue = selected ? toDateValue(selected) : null;
  const todayValue = toDateValue(today);

  useEffect(() => {
    gridRef.current
      ?.querySelector<HTMLButtonElement>('button[tabindex="0"]')
      ?.focus();
  }, [active]);

  function isBlocked(day: Date): boolean {
    return minDate !== null && day < minDate;
  }

  function choose(day: Date): void {
    if (!isBlocked(day)) {
      onSelect(toDateValue(day));
    }
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLTableElement>): void {
    const next = keyTarget(event.key, event.shiftKey, active);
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

  return (
    <>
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
          {month.label}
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
        ref={gridRef}
        className={styles.grid}
        role="grid"
        aria-labelledby={monthId}
        onKeyDown={onGridKeyDown}
      >
        <thead>
          <tr>
            {weekdays.map((name) => (
              <th key={name.long} scope="col" abbr={name.long}>
                {name.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {month.weeks.map((week) => (
            <tr key={week[0].value}>
              {week.map((day) => {
                const isSelected = day.value === selectedValue;
                const isToday = day.value === todayValue;
                return (
                  <td
                    key={day.value}
                    role="gridcell"
                    aria-selected={isSelected}
                  >
                    <button
                      type="button"
                      className={[
                        styles.day,
                        day.inMonth ? '' : styles.outside,
                        isSelected ? styles.selected : '',
                        isToday ? styles.today : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      tabIndex={day.value === activeValue ? 0 : -1}
                      aria-label={day.label}
                      aria-disabled={isBlocked(day.date) ? true : undefined}
                      aria-current={isToday ? 'date' : undefined}
                      onClick={() => {
                        setActive(day.date);
                        choose(day.date);
                      }}
                    >
                      {day.date.getDate()}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
