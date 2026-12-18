import { describe, expect, it } from 'vitest';
import type { Message } from '../../api/messages';
import { firstUnreadId } from './ChannelChat';

function message(id: string, createdAt: string, authorId: string): Message {
  return {
    id,
    channelId: 'channel-1',
    author: {
      id: authorId,
      username: authorId,
      displayName: authorId,
      avatarUrl: null,
    },
    clientMessageId: null,
    kind: 'user',
    parts: [{ type: 'text', text: id }],
    createdAt,
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

const messages = [
  message('m1', '2026-12-03T15:00:00.000Z', 'mina'),
  message('m2', '2026-12-03T15:01:00.000Z', 'rowan'),
  message('m3', '2026-12-03T15:02:00.000Z', 'mina'),
];

describe('firstUnreadId', () => {
  it('skips the reader’s own messages', () => {
    const since = { createdAt: '2026-12-03T15:00:00.000Z', id: 'm1' };
    expect(firstUnreadId(messages, since, 'rowan', false)).toBe('m3');
  });

  it('hides the divider when the unread run starts above the loaded page', () => {
    const since = { createdAt: '2026-12-03T14:00:00.000Z', id: null };
    expect(firstUnreadId(messages, since, 'rowan', true)).toBeNull();
    // With nothing older to load, the first message starts the run.
    expect(firstUnreadId(messages, since, 'rowan', false)).toBe('m1');
  });

  it('has no divider without a snapshot or a reader', () => {
    expect(firstUnreadId(messages, null, 'rowan', false)).toBeNull();
    expect(
      firstUnreadId(
        messages,
        { createdAt: '2026-12-03T14:00:00.000Z', id: null },
        undefined,
        false,
      ),
    ).toBeNull();
  });
});
