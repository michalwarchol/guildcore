import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEventSchema } from './schemas';

const valid = {
  name: '  Raid night ',
  date: '2026-12-12',
  time: '20:00',
  durationMinutes: '90',
  description: '',
  maxSlots: '5',
};

function errorsFor(values: Record<string, string>): Record<string, string> {
  const result = createEventSchema.safeParse(values);
  if (result.success) {
    return {};
  }
  return Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('createEventSchema', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts a complete event and trims the name', () => {
    const result = createEventSchema.parse(valid);
    expect(result.name).toBe('Raid night');
  });

  it('reports each bad field', () => {
    expect(
      errorsFor({
        name: ' ',
        date: '',
        time: '25:00',
        durationMinutes: '7',
        description: 'a'.repeat(1001),
        maxSlots: '0',
      }),
    ).toEqual({
      name: 'Enter an event name.',
      date: 'Choose a date.',
      time: 'Enter a time like 20:30.',
      durationMinutes: 'Choose a duration.',
      description: 'Description must be 1000 characters or fewer.',
      maxSlots: 'Enter a whole number from 1 to 100.',
    });
    expect(errorsFor({ ...valid, maxSlots: '101' })).toHaveProperty('maxSlots');
    expect(errorsFor({ ...valid, maxSlots: '2.5' })).toHaveProperty('maxSlots');
  });

  it('rejects a start that is not in the future', () => {
    expect(errorsFor({ ...valid, date: '2026-12-11', time: '11:45' })).toEqual({
      time: 'Choose a time in the future.',
    });
  });
});
