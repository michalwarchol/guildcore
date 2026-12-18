import { describe, expect, it } from 'vitest';
import {
  isAfter,
  isChannelUnread,
  withActivity,
  withReadMessage,
  type ChannelReadState,
  type GuildReadState,
} from './read-state';

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-01T10:00:01.000Z';
const A = 'aaaaaaaa-0000-4000-8000-000000000000';
const B = 'bbbbbbbb-0000-4000-8000-000000000000';

function entry(overrides: Partial<ChannelReadState> = {}): ChannelReadState {
  return {
    channelId: 'general',
    lastMessageId: B,
    lastMessageAt: T2,
    lastReadAt: T1,
    lastReadMessageId: A,
    ...overrides,
  };
}

function state(...channels: ChannelReadState[]): GuildReadState {
  return { channels };
}

describe('isAfter', () => {
  it('orders by time, then by id within the same millisecond', () => {
    expect(isAfter({ createdAt: T2, id: A }, { createdAt: T1, id: B })).toBe(
      true,
    );
    expect(isAfter({ createdAt: T1, id: B }, { createdAt: T1, id: A })).toBe(
      true,
    );
    expect(isAfter({ createdAt: T1, id: A }, { createdAt: T1, id: A })).toBe(
      false,
    );
    expect(isAfter({ createdAt: T1, id: A }, { createdAt: T2, id: B })).toBe(
      false,
    );
  });

  it('compares only times against a join time', () => {
    expect(isAfter({ createdAt: T1, id: A }, { createdAt: T1, id: null })).toBe(
      false,
    );
    expect(isAfter({ createdAt: T2, id: A }, { createdAt: T1, id: null })).toBe(
      true,
    );
  });
});

describe('isChannelUnread', () => {
  it('is unread when the newest message comes after the marker', () => {
    expect(isChannelUnread(entry())).toBe(true);
    expect(
      isChannelUnread(entry({ lastReadAt: T2, lastReadMessageId: B })),
    ).toBe(false);
  });

  it('is read when empty or unknown', () => {
    expect(
      isChannelUnread(entry({ lastMessageId: null, lastMessageAt: null })),
    ).toBe(false);
    expect(isChannelUnread(null)).toBe(false);
  });
});

describe('withReadMessage', () => {
  it('moves the marker forward only', () => {
    const current = state(entry());
    const read = withReadMessage(current, 'general', { createdAt: T2, id: B });
    expect(read?.channels[0]).toMatchObject({
      lastReadAt: T2,
      lastReadMessageId: B,
    });
    expect(withReadMessage(read, 'general', { createdAt: T1, id: A })).toBe(
      read,
    );
  });
});

describe('withActivity', () => {
  const later = '2026-12-01T10:00:05.000Z';

  it('records a newer message from someone else as unread', () => {
    const next = withActivity(
      state(entry({ lastReadAt: T2, lastReadMessageId: B })),
      {
        guildId: 'g',
        channelId: 'general',
        messageId: A,
        createdAt: later,
        authorId: 'mina',
      },
      'rowan',
    );
    expect(next?.channels[0]).toMatchObject({
      lastMessageId: A,
      lastMessageAt: later,
    });
    expect(isChannelUnread(next?.channels[0] ?? null)).toBe(true);
  });

  it('keeps the reader’s own message read', () => {
    const next = withActivity(
      state(entry()),
      {
        guildId: 'g',
        channelId: 'general',
        messageId: A,
        createdAt: later,
        authorId: 'rowan',
      },
      'rowan',
    );
    expect(isChannelUnread(next?.channels[0] ?? null)).toBe(false);
  });

  it('ignores an event older than the newest message', () => {
    const current = state(entry());
    expect(
      withActivity(
        current,
        {
          guildId: 'g',
          channelId: 'general',
          messageId: A,
          createdAt: T1,
          authorId: 'mina',
        },
        'rowan',
      ),
    ).toBe(current);
  });
});
