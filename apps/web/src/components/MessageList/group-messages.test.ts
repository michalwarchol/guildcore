import { describe, expect, it } from 'vitest';
import type { Message, MessageAuthor } from '../../api/messages';
import { groupMessages } from './group-messages';

function author(id: string, name: string): MessageAuthor {
  return { id, username: id, displayName: name, avatarUrl: null };
}

function message(
  id: string,
  authorId: string,
  name: string,
  createdAt = '2026-12-03T12:00:00.000Z',
): Message {
  return {
    id,
    channelId: 'channel-1',
    author: author(authorId, name),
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

describe('groupMessages', () => {
  it('starts a new run when another author interrupts', () => {
    const grouped = groupMessages([
      message('1', 'rowan', 'Rowan'),
      message('2', 'rowan', 'Rowan'),
      message('3', 'mina', 'Mina'),
      message('4', 'rowan', 'Rowan'),
    ]);

    expect(grouped.map((item) => item.showAuthor)).toEqual([
      true,
      false,
      true,
      true,
    ]);
  });

  it('keeps a same-author message in the run when it is under 30 minutes newer', () => {
    const grouped = groupMessages([
      message('1', 'rowan', 'Rowan', '2026-12-03T12:00:00.000Z'),
      message('2', 'rowan', 'Rowan', '2026-12-03T12:29:00.000Z'),
    ]);

    expect(grouped.map((item) => item.showAuthor)).toEqual([true, false]);
  });

  it('never groups messages from deleted accounts', () => {
    const deleted = (id: string): Message => ({
      ...message(id, 'gone', 'Gone'),
      author: null,
    });

    const grouped = groupMessages([deleted('1'), deleted('2')]);

    expect(grouped.map((item) => item.showAuthor)).toEqual([true, true]);
  });

  it('starts a new run when the same author continues after 30 minutes', () => {
    const grouped = groupMessages([
      message('1', 'rowan', 'Rowan', '2026-12-03T12:00:00.000Z'),
      message('2', 'rowan', 'Rowan', '2026-12-03T12:30:00.000Z'),
    ]);

    expect(grouped.map((item) => item.showAuthor)).toEqual([true, true]);
  });

  it('starts a new run when a timestamp cannot be parsed', () => {
    const grouped = groupMessages([
      message('1', 'rowan', 'Rowan', '2026-12-03T12:00:00.000Z'),
      message('2', 'rowan', 'Rowan', 'not-a-date'),
    ]);

    expect(grouped.map((item) => item.showAuthor)).toEqual([true, true]);
  });
});
