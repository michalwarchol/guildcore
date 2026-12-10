import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../../api/messages';
import {
  messageExcerpt,
  messageMenuOptions,
  messageText,
} from './message-menu';

function message(overrides: Partial<Message> = {}): Message {
  return {
    id: 'message-1',
    channelId: 'channel-1',
    author: {
      id: 'user-1',
      username: 'rowan',
      displayName: 'Rowan Ash',
      avatarUrl: null,
    },
    clientMessageId: null,
    kind: 'user',
    parts: [{ type: 'text', text: 'Hello' }],
    createdAt: '2026-12-03T15:04:00.000Z',
    editedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

const handlers = {
  onEdit: vi.fn(),
  onCopy: vi.fn(),
  onRemove: vi.fn(),
};

describe('messageText', () => {
  it('joins text parts and skips file parts', () => {
    expect(
      messageText(
        message({
          parts: [
            { type: 'text', text: 'Map' },
            { type: 'image', url: 'u', contentType: 'image/png', size: 1 },
            {
              type: 'attachment',
              url: 'a',
              filename: 'a.pdf',
              contentType: 'application/pdf',
              size: 1,
            },
          ],
        }),
      ),
    ).toBe('Map');
  });
});

describe('messageExcerpt', () => {
  it('keeps a short message and shortens a long one', () => {
    expect(messageExcerpt('  Hello\nthere  ')).toBe('Hello there');
    expect(messageExcerpt('a'.repeat(180))).toBe(`${'a'.repeat(139)}…`);
  });
});

describe('messageMenuOptions', () => {
  it('offers edit, copy, and remove on your own message', () => {
    const options = messageMenuOptions(message(), 'user-1', handlers);

    expect(options?.map((option) => option.label)).toEqual([
      'Edit',
      'Copy text',
      'Remove',
    ]);
    expect(options?.[1]?.divider).toBe(true);
    expect(options?.[2]?.variant).toBe('danger');
  });

  it('offers only copy on someone else’s message', () => {
    const options = messageMenuOptions(message(), 'user-2', handlers);

    expect(options?.map((option) => option.id)).toEqual(['copy']);
  });

  it('offers nothing for a deleted or pending message', () => {
    expect(
      messageMenuOptions(
        message({ deletedAt: '2026-12-03T16:00:00.000Z', parts: [] }),
        'user-1',
        handlers,
      ),
    ).toBeUndefined();
    expect(
      messageMenuOptions(message({ pending: true }), 'user-1', handlers),
    ).toBeUndefined();
  });
});
