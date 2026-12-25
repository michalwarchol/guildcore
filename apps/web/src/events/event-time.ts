import { hour12Option } from '../preferences/preferences';

const MINUTE_MS = 60_000;
const DAY_MINUTES = 1440;

/** Durations offered when creating an event, in minutes. */
export const DURATION_PRESETS = [
  15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440,
] as const;

export const EVENT_MIN_DURATION = 15;
export const EVENT_MAX_DURATION = 1440;
export const EVENT_NAME_LIMIT = 100;
export const EVENT_DESCRIPTION_LIMIT = 1000;
export const EVENT_MIN_SLOTS = 1;
export const EVENT_MAX_SLOTS = 100;

export type EventStatus = 'upcoming' | 'live' | 'ended';

const DATE_VALUE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_VALUE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Formats a local calendar day as `YYYY-MM-DD`. */
export function toDateValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Formats a local time of day as `HH:mm`. */
export function toTimeValue(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Reads `YYYY-MM-DD` as local midnight; rejects impossible days like 02-30. */
export function parseDateValue(value: string): Date | null {
  const match = DATE_VALUE.exec(value);
  if (!match) {
    return null;
  }
  const [year, month, day] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function isTimeValue(value: string): boolean {
  return TIME_VALUE.test(value);
}

/** Combines a local date and time of day into one instant. */
export function combineLocalDateTime(date: string, time: string): Date | null {
  const day = parseDateValue(date);
  const match = TIME_VALUE.exec(time);
  if (!day || !match) {
    return null;
  }
  day.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return day;
}

/**
 * Reads what people type into a time field: `20:30`, `2030`, `9`, `9.30`,
 * `9:30 pm`. Returns `HH:mm`, or null when it is not a time.
 */
export function parseTimeInput(raw: string): string | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, '');
  const match = /^(\d{1,2})(?:[:.h]?(\d{2}))?(am|pm|a|p)?$/.exec(text);
  if (!match) {
    return null;
  }
  let hours = Number(match[1]);
  const minutes = match[2] === undefined ? 0 : Number(match[2]);
  const meridiem = match[3]?.[0];
  if (minutes > 59) {
    return null;
  }
  if (meridiem) {
    if (hours < 1 || hours > 12) {
      return null;
    }
    hours = (hours % 12) + (meridiem === 'p' ? 12 : 0);
  }
  if (hours > 23) {
    return null;
  }
  return `${pad(hours)}:${pad(minutes)}`;
}

/** The next whole hour after `now`, a friendly default start. */
export function nextWholeHour(now: Date): Date {
  const next = new Date(now);
  next.setMinutes(0, 0, 0);
  next.setHours(next.getHours() + 1);
  return next;
}

export function eventEnd(startsAt: string, durationMinutes: number): Date {
  return new Date(new Date(startsAt).getTime() + durationMinutes * MINUTE_MS);
}

export function eventStatus(
  startsAt: string,
  durationMinutes: number,
  now: Date,
): EventStatus {
  const start = new Date(startsAt).getTime();
  if (now.getTime() < start) {
    return 'upcoming';
  }
  return now.getTime() < eventEnd(startsAt, durationMinutes).getTime()
    ? 'live'
    : 'ended';
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest} min`;
  }
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "in 40 min", "in 3 h 5 min" or "in 2 days"; "now" once the start has passed. */
export function formatStartsIn(startsAt: string, now: Date): string {
  const wait = new Date(startsAt).getTime() - now.getTime();
  if (wait <= 0) {
    return 'now';
  }
  const minutes = Math.max(1, Math.round(wait / MINUTE_MS));
  if (minutes <= DAY_MINUTES) {
    return `in ${formatDuration(minutes)}`;
  }
  const days = Math.round(minutes / DAY_MINUTES);
  return days === 1 ? 'in 1 day' : `in ${days} days`;
}

/** "Sat, 12 Dec, 20:00" in the viewer's locale and time zone. */
export function formatEventStart(startsAt: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: hour12Option(),
  }).format(new Date(startsAt));
}

/** "Sat, 12 Dec, 20:00 – 22:00", with the end date when it is another day. */
export function formatEventRange(
  startsAt: string,
  durationMinutes: number,
  locale?: string,
): string {
  const start = new Date(startsAt);
  const end = eventEnd(startsAt, durationMinutes);
  const sameDay = toDateValue(start) === toDateValue(end);
  const endText = sameDay
    ? new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: hour12Option(),
      }).format(end)
    : formatEventStart(end.toISOString(), locale);
  return `${formatEventStart(startsAt, locale)} – ${endText}`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
