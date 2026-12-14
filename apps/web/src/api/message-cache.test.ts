import { describe, expect, it } from 'vitest';
import {
  applyPinChange,
  markDeleted,
  mergeNewestPage,
  optimisticMessage,
  prependMessage,
  replaceMessage,
  upsertIncoming,
  type MessageHistory,
} from './message-cache';
import type { Message, MessagePage } from './messages';

function message(
  id: string,
  text: string,
  clientMessageId: string | null = null,
): Message {
  return {
    id,
    channelId: 'channel-1',
    author: {
      id: 'user-1',
      username: 'rowan',
      displayName: 'Rowan',
      avatarUrl: null,
    },
    clientMessageId,
    kind: 'user',
    parts: [{ type: 'text', text }],
    createdAt: '2026-12-03T15:00:00.000Z',
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

function history(page: MessagePage): MessageHistory {
  return { pages: [page], pageParams: [undefined] };
}

describe('message cache', () => {
  it('replaces a pending send when the same client id arrives', () => {
    const pending = message('pending:client-1', 'Hello', 'client-1');
    pending.pending = true;
    const saved = message('server-1', 'Hello', 'client-1');
    const current = prependMessage(undefined, pending);

    const next = upsertIncoming(current, saved);

    expect(next.pages[0]?.messages).toEqual([saved]);
  });

  it('changes a loaded message in place and ignores one that is not loaded', () => {
    const current = history({
      messages: [message('m2', 'second'), message('m1', 'first')],
      nextCursor: 'older',
    });

    const next = replaceMessage(current, message('m1', 'edited'));
    expect(next?.pages[0]?.messages).toEqual([
      message('m2', 'second'),
      message('m1', 'edited'),
    ]);
    expect(replaceMessage(current, message('m0', 'old'))).toBe(current);
    expect(replaceMessage(undefined, message('m0', 'old'))).toBeUndefined();
  });

  it('prepends messages that arrived during a reconnect when history still overlaps', () => {
    const current = history({
      messages: [message('m2', 'second'), message('m1', 'first')],
      nextCursor: 'older',
    });
    const fresh: MessagePage = {
      messages: [message('m3', 'third'), message('m2', 'second')],
      nextCursor: 'm1',
    };

    const next = mergeNewestPage(current, fresh);

    expect(next.pages[0]?.messages.map((item) => item.id)).toEqual([
      'm3',
      'm2',
      'm1',
    ]);
    expect(next.pages[0]?.nextCursor).toBe('older');
  });

  it('replaces loaded history when a reconnect page does not overlap', () => {
    const current = history({
      messages: [message('m1', 'first')],
      nextCursor: null,
    });
    const fresh: MessagePage = {
      messages: [message('m9', 'ninth'), message('m8', 'eighth')],
      nextCursor: 'gap',
    };

    const next = mergeNewestPage(current, fresh);

    expect(next.pages).toHaveLength(1);
    expect(next.pages[0]?.messages.map((item) => item.id)).toEqual([
      'm9',
      'm8',
    ]);
    expect(next.pageParams).toEqual([undefined]);
  });

  it('replaces a removed message with a tombstone', () => {
    const current = history({
      messages: [message('m1', 'secret')],
      nextCursor: null,
    });

    const next = markDeleted(current, 'm1', '2026-12-03T16:00:00.000Z');

    expect(next?.pages[0]?.messages[0]).toMatchObject({
      id: 'm1',
      parts: [],
      deletedAt: '2026-12-03T16:00:00.000Z',
    });
  });
  it('builds a pending message with file parts and no empty text', () => {
    const { author } = message('m', 'x');
    if (!author) {
      throw new Error('The fixture message has an author');
    }
    const pending = optimisticMessage(
      'channel-1',
      {
        clientMessageId: 'client-1',
        text: '',
        images: [new File(['a'], 'one.png', { type: 'image/png' })],
        attachments: [
          new File(['bb'], 'plan.pdf', { type: 'application/pdf' }),
        ],
      },
      author,
    );

    expect(pending).toMatchObject({
      id: 'pending:client-1',
      pending: true,
      parts: [
        { type: 'image', url: '', contentType: 'image/png', size: 1 },
        {
          type: 'attachment',
          url: '',
          filename: 'plan.pdf',
          contentType: 'application/pdf',
          size: 2,
        },
      ],
    });
  });
});

describe('pinned list cache', () => {
  function pinnedAt(id: string, at: string): Message {
    return { ...message(id, id), pinnedAt: at };
  }

  it('inserts a newly pinned message by pin time and updates one in place', () => {
    const current = {
      messages: [
        pinnedAt('newest', '2026-12-05T00:00:00.000Z'),
        pinnedAt('oldest', '2026-12-01T00:00:00.000Z'),
      ],
    };

    const added = applyPinChange(
      current,
      pinnedAt('middle', '2026-12-03T00:00:00.000Z'),
    );
    expect(added?.messages.map((item) => item.id)).toEqual([
      'newest',
      'middle',
      'oldest',
    ]);

    const edited = applyPinChange(added, {
      ...pinnedAt('oldest', '2026-12-01T00:00:00.000Z'),
      parts: [{ type: 'text', text: 'edited' }],
    });
    expect(edited?.messages.map((item) => item.id)).toEqual([
      'newest',
      'middle',
      'oldest',
    ]);
    expect(edited?.messages[2]?.parts).toEqual([
      { type: 'text', text: 'edited' },
    ]);
  });

  it('drops unpinned and deleted messages, and ignores unrelated ones', () => {
    const current = {
      messages: [
        pinnedAt('a', '2026-12-05T00:00:00.000Z'),
        pinnedAt('b', '2026-12-04T00:00:00.000Z'),
      ],
    };

    expect(
      applyPinChange(current, message('a', 'a'))?.messages.map(
        (item) => item.id,
      ),
    ).toEqual(['b']);
    expect(
      applyPinChange(current, {
        ...pinnedAt('b', '2026-12-04T00:00:00.000Z'),
        deletedAt: '2026-12-06T00:00:00.000Z',
      })?.messages.map((item) => item.id),
    ).toEqual(['a']);
    expect(applyPinChange(current, message('other', 'x'))).toBe(current);
  });

  it('waits until the list has been loaded', () => {
    expect(
      applyPinChange(undefined, pinnedAt('a', '2026-12-05T00:00:00.000Z')),
    ).toBeUndefined();
  });

  it('clears the pin of a message marked deleted', () => {
    const deleted = markDeleted(
      history({
        messages: [pinnedAt('a', '2026-12-05T00:00:00.000Z')],
        nextCursor: null,
      }),
      'a',
      '2026-12-06T00:00:00.000Z',
    );
    expect(deleted?.pages[0]?.messages[0]).toMatchObject({
      pinnedAt: null,
      pinnedBy: null,
      parts: [],
    });
  });

  it('replaces a loaded message in a history window, whatever its page params', () => {
    const window = {
      pages: [{ messages: [message('a', 'old')], nextCursor: 'c' }],
      pageParams: [{ around: 'a' }],
    };

    const next = replaceMessage(window, message('a', 'new'));

    expect(next?.pageParams).toEqual([{ around: 'a' }]);
    expect(next?.pages[0]?.messages[0]?.parts).toEqual([
      { type: 'text', text: 'new' },
    ]);
    expect(replaceMessage(window, message('b', 'x'))).toBe(window);
  });
});
