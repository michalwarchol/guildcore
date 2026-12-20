import { describe, expect, it } from 'vitest';
import { describePlaytime, formatPlaytime } from './format-playtime';

describe('formatPlaytime', () => {
  it.each([
    [0, '0 min'],
    [45, '45 min'],
    [60, '1 h'],
    [89, '1 h'],
    [90, '2 h'],
    [123_456, '2,058 h'],
  ])('shows %i minutes as %s', (minutes, expected) => {
    expect(formatPlaytime(minutes)).toBe(expected);
  });
});

describe('describePlaytime', () => {
  it('adds recent playtime only when there is some', () => {
    expect(describePlaytime(720, 180)).toBe('12 h total · 3 h past 2 weeks');
    expect(describePlaytime(720, 0)).toBe('12 h total');
  });
});
