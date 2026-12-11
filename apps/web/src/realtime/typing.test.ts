import { describe, expect, it } from 'vitest';
import { markTyping, nextExpiry, pruneExpired, removeTyper } from './typing';

const mina = { id: 'mina', displayName: 'Mina Cole', avatarUrl: null };
const ivo = { id: 'ivo', displayName: 'Ivo Park', avatarUrl: null };

describe('typing state', () => {
  it('keeps typers in the order they started and refreshes their expiry', () => {
    let entries = markTyping([], mina, 0, 6_000);
    entries = markTyping(entries, ivo, 1_000, 6_000);
    entries = markTyping(entries, mina, 3_000, 6_000);

    expect(entries.map((entry) => entry.user.id)).toEqual(['mina', 'ivo']);
    expect(entries[0]).toMatchObject({ startedAt: 0, expiresAt: 9_000 });
    expect(nextExpiry(entries)).toBe(7_000);
  });

  it('removes a typer and prunes expired ones', () => {
    const entries = markTyping(
      markTyping([], mina, 0, 6_000),
      ivo,
      2_000,
      6_000,
    );

    expect(removeTyper(entries, 'mina').map((entry) => entry.user.id)).toEqual([
      'ivo',
    ]);
    expect(pruneExpired(entries, 6_000).map((entry) => entry.user.id)).toEqual([
      'ivo',
    ]);
    expect(pruneExpired(entries, 1_000)).toBe(entries);
    expect(removeTyper(entries, 'nobody')).toBe(entries);
    expect(nextExpiry([])).toBeNull();
  });
});
