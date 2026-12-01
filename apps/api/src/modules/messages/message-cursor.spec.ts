import { BadRequestException } from '@nestjs/common';
import {
  clampMessageLimit,
  decodeMessageCursor,
  encodeMessageCursor,
} from './message-cursor';

describe('message cursors', () => {
  it('round-trips a history position', () => {
    const createdAt = new Date('2026-12-01T12:00:00.000Z');
    const id = '8f2ab5c5-d4a0-4d74-9f72-79b62a1a181e';
    const decoded = decodeMessageCursor(encodeMessageCursor(createdAt, id));
    expect(decoded).toEqual({ createdAt: createdAt.toISOString(), id });
  });

  it('rejects a cursor that is not a channel position', () => {
    expect(decodeMessageCursor(undefined)).toBeNull();
    expect(decodeMessageCursor('not-a-cursor')).toBeNull();
    expect(
      decodeMessageCursor(
        Buffer.from(
          JSON.stringify({ createdAt: 'yesterday', id: '1' }),
        ).toString('base64url'),
      ),
    ).toBeNull();
  });

  it('clamps the page size and rejects a non-integer', () => {
    expect(clampMessageLimit(undefined)).toBe(50);
    expect(clampMessageLimit('0')).toBe(1);
    expect(clampMessageLimit('1000')).toBe(100);
    expect(clampMessageLimit('25')).toBe(25);
    expect(() => clampMessageLimit('10.5')).toThrow(BadRequestException);
  });
});
