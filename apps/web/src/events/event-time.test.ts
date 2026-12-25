import { describe, expect, it } from 'vitest';
import {
  combineLocalDateTime,
  eventEnd,
  eventStatus,
  formatDuration,
  formatEventRange,
  formatStartsIn,
  nextWholeHour,
  parseDateValue,
  parseTimeInput,
  toDateValue,
  toTimeValue,
} from './event-time';
import { reloadPreferences, setPreferences } from '../preferences/preferences';

describe('event time helpers', () => {
  it('says how long until an event starts', () => {
    const now = new Date('2026-12-11T12:00:00.000Z');
    const inMinutes = (minutes: number): string =>
      formatStartsIn(
        new Date(now.getTime() + minutes * 60_000).toISOString(),
        now,
      );
    expect(inMinutes(-5)).toBe('now');
    expect(inMinutes(0)).toBe('now');
    expect(inMinutes(0.5)).toBe('in 1 min');
    expect(inMinutes(0.2)).toBe('in 1 min');
    expect(inMinutes(40)).toBe('in 40 min');
    // The clock is refreshed every 30 seconds, so it can run a little behind.
    expect(inMinutes(40.4)).toBe('in 40 min');
    expect(inMinutes(180)).toBe('in 3 h');
    expect(inMinutes(185)).toBe('in 3 h 5 min');
    expect(inMinutes(1500)).toBe('in 1 day');
    expect(inMinutes(2 * 1440)).toBe('in 2 days');
  });

  it('round-trips local dates and rejects impossible days', () => {
    const date = parseDateValue('2026-12-11');
    expect(date && toDateValue(date)).toBe('2026-12-11');
    expect(parseDateValue('2026-02-30')).toBeNull();
    expect(parseDateValue('11/12/2026')).toBeNull();
  });

  it('combines a local date and time into one instant', () => {
    const start = combineLocalDateTime('2026-12-11', '20:30');
    expect(start).toEqual(new Date(2026, 11, 11, 20, 30));
    expect(start && toTimeValue(start)).toBe('20:30');
    expect(combineLocalDateTime('2026-12-11', '24:00')).toBeNull();
    expect(combineLocalDateTime('', '20:30')).toBeNull();
  });

  it.each([
    ['20:30', '20:30'],
    ['2030', '20:30'],
    ['930', '09:30'],
    ['9', '09:00'],
    ['9.45', '09:45'],
    ['8pm', '20:00'],
    ['12 am', '00:00'],
    ['12:15pm', '12:15'],
    ['24:00', null],
    ['13pm', null],
    ['9:75', null],
    ['soon', null],
  ])('reads typed time %s as %s', (typed, expected) => {
    expect(parseTimeInput(typed)).toBe(expected);
  });

  it('suggests the next whole hour', () => {
    expect(nextWholeHour(new Date(2026, 11, 11, 23, 10))).toEqual(
      new Date(2026, 11, 12, 0, 0),
    );
  });

  it('works out the end and status of an event', () => {
    const start = '2026-12-11T20:00:00.000Z';
    expect(eventEnd(start, 90).toISOString()).toBe('2026-12-11T21:30:00.000Z');
    expect(eventStatus(start, 90, new Date('2026-12-11T19:59:00Z'))).toBe(
      'upcoming',
    );
    expect(eventStatus(start, 90, new Date('2026-12-11T20:00:00Z'))).toBe(
      'live',
    );
    expect(eventStatus(start, 90, new Date('2026-12-11T21:30:00Z'))).toBe(
      'ended',
    );
  });

  it('formats durations and ranges', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(90)).toBe('1 h 30 min');
    const start = new Date(2026, 11, 12, 20, 0).toISOString();
    expect(formatEventRange(start, 120, 'en-GB')).toBe(
      'Sat 12 Dec, 20:00 – 22:00',
    );
    expect(formatEventRange(start, 300, 'en-GB')).toBe(
      'Sat 12 Dec, 20:00 – Sun 13 Dec, 01:00',
    );
  });

  it('formats event times with the chosen clock', () => {
    const start = new Date(2026, 11, 12, 20, 0).toISOString();
    setPreferences({ timeFormat: '12h' });
    try {
      expect(formatEventRange(start, 120, 'en-GB')).toMatch(
        /^Sat 12 Dec, 0?8:00\s?pm – 10:00\s?pm$/i,
      );
    } finally {
      localStorage.clear();
      reloadPreferences();
    }
  });
});
