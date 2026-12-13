import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changePasswordSchema, eventSchema } from './schemas';

const valid = {
  name: '  Raid night ',
  date: '2026-12-12',
  time: '20:00',
  durationMinutes: '90',
  description: '',
  maxSlots: '5',
};

function errorsFor(values: Record<string, string>): Record<string, string> {
  const result = eventSchema.safeParse(values);
  if (result.success) {
    return {};
  }
  return Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('eventSchema', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('accepts a complete event and trims the name', () => {
    const result = eventSchema.parse(valid);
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

  it('accepts any whole duration from 15 minutes to a day', () => {
    expect(errorsFor({ ...valid, durationMinutes: '75' })).toEqual({});
    for (const durationMinutes of ['', '14', '1441', '20.5']) {
      expect(errorsFor({ ...valid, durationMinutes })).toEqual({
        durationMinutes: 'Choose a duration.',
      });
    }
  });

  it('rejects a start that is not in the future', () => {
    expect(errorsFor({ ...valid, date: '2026-12-11', time: '11:45' })).toEqual({
      time: 'Choose a time in the future.',
    });
  });
});

describe('changePasswordSchema', () => {
  function passwordErrors(
    values: Record<string, string>,
  ): Record<string, string> {
    const result = changePasswordSchema.safeParse(values);
    if (result.success) {
      return {};
    }
    return Object.fromEntries(
      result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
    );
  }

  it('accepts a matching new password', () => {
    expect(
      passwordErrors({
        currentPassword: 'password123',
        newPassword: 'password456',
        confirmPassword: 'password456',
      }),
    ).toEqual({});
  });

  it('reports a missing current password, a short new one and a mismatch', () => {
    expect(
      passwordErrors({
        currentPassword: '',
        newPassword: 'short',
        confirmPassword: 'other',
      }),
    ).toEqual({
      currentPassword: 'Enter your current password.',
      newPassword: 'Password must be 8–128 characters.',
      confirmPassword: 'Passwords do not match.',
    });
    expect(
      passwordErrors({
        currentPassword: 'password123',
        newPassword: 'password456',
        confirmPassword: 'password789',
      }),
    ).toEqual({ confirmPassword: 'Passwords do not match.' });
  });

  it('rejects reusing the current password', () => {
    expect(
      passwordErrors({
        currentPassword: 'password123',
        newPassword: 'password123',
        confirmPassword: 'password123',
      }),
    ).toEqual({
      newPassword: 'Choose a password different from the current one.',
    });
  });
});
