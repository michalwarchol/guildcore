import { toDateValue } from '../../events/event-time';

export type CalendarDay = {
  date: Date;
  /** `YYYY-MM-DD` */
  value: string;
  /** The full date, for screen readers. */
  label: string;
  inMonth: boolean;
};

export type CalendarMonth = {
  label: string;
  weeks: CalendarDay[][];
};

export type WeekdayName = {
  short: string;
  long: string;
};

const DAYS_SHOWN = 42;
const A_MONDAY = new Date(2024, 0, 1);

export function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Same day of month in another month, clamped to that month's last day. */
export function addMonths(date: Date, months: number): Date {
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
export function mondayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/** The day a grid key moves to from `active`, or null for other keys. */
export function keyTarget(
  key: string,
  shiftKey: boolean,
  active: Date,
): Date | null {
  switch (key) {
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
      return addMonths(active, shiftKey ? -12 : -1);
    case 'PageDown':
      return addMonths(active, shiftKey ? 12 : 1);
    default:
      return null;
  }
}

/** The selected day, else today, or the minimum when it is later than today. */
export function initialDay(
  selected: Date | null,
  min: Date | null,
  today: Date,
): Date {
  return selected ?? (min && min > today ? min : today);
}

/** Six full weeks, Monday first, around the given month. */
export function buildMonth(
  year: number,
  month: number,
  locale?: string,
): CalendarMonth {
  const monthStart = new Date(year, month, 1);
  const gridStart = addDays(monthStart, -mondayIndex(monthStart));
  const dayLabel = new Intl.DateTimeFormat(locale, { dateStyle: 'full' });
  const days = Array.from({ length: DAYS_SHOWN }, (_, index): CalendarDay => {
    const date = addDays(gridStart, index);
    return {
      date,
      value: toDateValue(date),
      label: dayLabel.format(date),
      inMonth: date.getMonth() === month,
    };
  });
  return {
    label: new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
    }).format(monthStart),
    weeks: Array.from({ length: DAYS_SHOWN / 7 }, (_, week) =>
      days.slice(week * 7, week * 7 + 7),
    ),
  };
}

/** Monday to Sunday. */
export function weekdayNames(locale?: string): WeekdayName[] {
  const short = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(locale, { weekday: 'long' });
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(A_MONDAY, index);
    return { short: short.format(day), long: long.format(day) };
  });
}
