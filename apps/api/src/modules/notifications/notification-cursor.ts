import { BadRequestException } from '@nestjs/common';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const NOTIFICATION_PAGE_SIZE = 20;

export interface NotificationCursor {
  createdAt: string;
  id: string;
}

export function encodeNotificationCursor(createdAt: Date, id: string): string {
  return Buffer.from(
    JSON.stringify({ createdAt: createdAt.toISOString(), id }),
    'utf8',
  ).toString('base64url');
}

/** Undefined means the newest page; anything unreadable is a 400. */
export function decodeNotificationCursor(
  value: string | undefined,
): NotificationCursor | null {
  if (value === undefined || value === '') {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    );
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'createdAt' in parsed &&
      'id' in parsed &&
      typeof parsed.createdAt === 'string' &&
      typeof parsed.id === 'string' &&
      UUID.test(parsed.id)
    ) {
      const createdAt = new Date(parsed.createdAt);
      if (!Number.isNaN(createdAt.getTime())) {
        return { createdAt: createdAt.toISOString(), id: parsed.id };
      }
    }
  } catch {
    // Fall through to the error below.
  }
  throw new BadRequestException('cursor is not valid');
}
