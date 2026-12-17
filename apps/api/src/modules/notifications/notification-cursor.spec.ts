import { BadRequestException } from '@nestjs/common';
import {
  decodeNotificationCursor,
  encodeNotificationCursor,
} from './notification-cursor';

const ID = '7d1f3c2a-9b0e-4c5d-8e6f-1a2b3c4d5e6f';

describe('notification cursor', () => {
  it('round-trips a position', () => {
    const at = new Date('2026-12-16T10:00:00.123Z');
    expect(decodeNotificationCursor(encodeNotificationCursor(at, ID))).toEqual({
      createdAt: at.toISOString(),
      id: ID,
    });
  });

  it('reads a missing cursor as the newest page', () => {
    expect(decodeNotificationCursor(undefined)).toBeNull();
    expect(decodeNotificationCursor('')).toBeNull();
  });

  it('rejects anything it did not write', () => {
    const bad = [
      'garbage',
      Buffer.from('{"createdAt":"nope","id":"' + ID + '"}').toString(
        'base64url',
      ),
      Buffer.from('{"createdAt":"2026-12-16T10:00:00Z","id":"x"}').toString(
        'base64url',
      ),
    ];
    for (const value of bad) {
      expect(() => decodeNotificationCursor(value)).toThrow(
        BadRequestException,
      );
    }
  });
});
