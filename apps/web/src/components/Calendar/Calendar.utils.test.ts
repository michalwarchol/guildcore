import { afterEach, describe, expect, it, vi } from 'vitest';
import { toDateValue } from '../../events/event-time';
import {
  addDays,
  addMonths,
  buildMonth,
  initialDay,
  keyTarget,
  mondayIndex,
  startOfToday,
  weekdayNames,
} from './Calendar.utils';

const at = (year: number, month: number, date: number): Date =>
  new Date(year, month - 1, date);

describe('startOfToday', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is local midnight of the current day', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 23, 59));
    expect(startOfToday()).toEqual(at(2026, 12, 11));
  });
});

describe('addDays', () => {
  it('crosses month and year ends', () => {
    expect(toDateValue(addDays(at(2026, 12, 30), 3))).toBe('2027-01-02');
    expect(toDateValue(addDays(at(2026, 3, 1), -1))).toBe('2026-02-28');
  });
});

describe('addMonths', () => {
  it('keeps the day of month', () => {
    expect(toDateValue(addMonths(at(2026, 5, 15), 1))).toBe('2026-06-15');
    expect(toDateValue(addMonths(at(2026, 1, 15), -1))).toBe('2025-12-15');
  });

  it("clamps to the target month's last day", () => {
    expect(toDateValue(addMonths(at(2026, 1, 31), 1))).toBe('2026-02-28');
    expect(toDateValue(addMonths(at(2024, 2, 29), 12))).toBe('2025-02-28');
    expect(toDateValue(addMonths(at(2026, 3, 31), -1))).toBe('2026-02-28');
  });
});

describe('mondayIndex', () => {
  it('counts from Monday', () => {
    expect(mondayIndex(at(2026, 12, 14))).toBe(0);
    expect(mondayIndex(at(2026, 12, 20))).toBe(6);
  });
});

describe('keyTarget', () => {
  const wednesday = at(2026, 12, 30);
  const target = (key: string, shiftKey = false): string | null => {
    const next = keyTarget(key, shiftKey, wednesday);
    return next ? toDateValue(next) : null;
  };

  it('moves by days and weeks with the arrows', () => {
    expect(target('ArrowLeft')).toBe('2026-12-29');
    expect(target('ArrowRight')).toBe('2026-12-31');
    expect(target('ArrowUp')).toBe('2026-12-23');
    expect(target('ArrowDown')).toBe('2027-01-06');
  });

  it('jumps to the week ends with Home and End', () => {
    expect(target('Home')).toBe('2026-12-28');
    expect(target('End')).toBe('2027-01-03');
  });

  it('pages months, or years with Shift', () => {
    expect(target('PageUp')).toBe('2026-11-30');
    expect(target('PageDown')).toBe('2027-01-30');
    expect(target('PageUp', true)).toBe('2025-12-30');
    expect(target('PageDown', true)).toBe('2027-12-30');
  });

  it('ignores other keys', () => {
    expect(target('Enter')).toBeNull();
    expect(target('a')).toBeNull();
  });
});

describe('initialDay', () => {
  const today = at(2026, 12, 11);

  it('prefers the selected day', () => {
    const selected = at(2026, 1, 1);
    expect(initialDay(selected, at(2026, 12, 20), today)).toBe(selected);
  });

  it('uses the minimum only when it is later than today', () => {
    const later = at(2026, 12, 20);
    expect(initialDay(null, later, today)).toBe(later);
    expect(initialDay(null, at(2026, 12, 1), today)).toBe(today);
    expect(initialDay(null, null, today)).toBe(today);
  });
});

describe('buildMonth', () => {
  it('lays out six weeks starting on the Monday before the 1st', () => {
    const month = buildMonth(2026, 11, 'en-GB');
    expect(month.label).toBe('December 2026');
    expect(month.weeks).toHaveLength(6);
    expect(month.weeks.every((week) => week.length === 7)).toBe(true);
    const days = month.weeks.flat();
    expect(days[0].value).toBe('2026-11-30');
    expect(days[41].value).toBe('2027-01-10');
    expect(days[0]).toMatchObject({
      inMonth: false,
      label: 'Monday, 30 November 2026',
    });
    expect(days[1]).toMatchObject({ value: '2026-12-01', inMonth: true });
    expect(days.filter((entry) => entry.inMonth)).toHaveLength(31);
  });

  it('starts on the 1st when it is a Monday', () => {
    expect(buildMonth(2026, 5, 'en-GB').weeks[0][0].value).toBe('2026-06-01');
  });
});

describe('weekdayNames', () => {
  it('lists Monday to Sunday', () => {
    const names = weekdayNames('en-GB');
    expect(names.map((name) => name.short)).toEqual([
      'M',
      'T',
      'W',
      'T',
      'F',
      'S',
      'S',
    ]);
    expect(names[0].long).toBe('Monday');
    expect(names[6].long).toBe('Sunday');
  });
});
