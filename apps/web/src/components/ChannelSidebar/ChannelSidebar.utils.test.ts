import type { DragEvent, KeyboardEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ChannelTree } from '../../api/channels';
import {
  allowDrop,
  countChannels,
  insertionFor,
  mentionCountsOf,
  onSectionKey,
  readDrag,
  sameDropLine,
  sectionLineEdge,
  showsChannelLine,
  unreadChannelIdsOf,
  writeDrag,
  type DropLine,
} from './ChannelSidebar.utils';

const MIME = 'application/x-guildcore-dnd';

function dragEvent(
  data: Record<string, string> = {},
  preventDefault = vi.fn(),
  stopPropagation = vi.fn(),
): DragEvent {
  const store = new Map(Object.entries(data));
  return {
    preventDefault,
    stopPropagation,
    dataTransfer: {
      effectAllowed: 'all',
      dropEffect: 'none',
      setData: (type: string, value: string) => store.set(type, value),
      getData: (type: string) => store.get(type) ?? '',
    },
  } as unknown as DragEvent;
}

function keyEvent(
  key: string,
  preventDefault = vi.fn(),
): KeyboardEvent<HTMLHeadingElement> {
  return {
    key,
    preventDefault,
  } as unknown as KeyboardEvent<HTMLHeadingElement>;
}

describe('countChannels', () => {
  it('counts channels inside and outside sections', () => {
    const tree = {
      canManage: false,
      channels: [{}, {}],
      sections: [{ channels: [{}] }, { channels: [] }, { channels: [{}, {}] }],
    } as unknown as ChannelTree;
    expect(countChannels(tree)).toBe(5);
  });
});

describe('mentionCountsOf', () => {
  it('maps channel ids to their unread mention counts', () => {
    const counts = mentionCountsOf({
      channels: [
        { channelId: 'a', count: 3, oldestMessageId: 'm-1' },
        { channelId: 'b', count: 120, oldestMessageId: 'm-2' },
      ],
    });
    expect([...counts]).toEqual([
      ['a', 3],
      ['b', 120],
    ]);
  });

  it('is empty before the counts load', () => {
    expect(mentionCountsOf(undefined).size).toBe(0);
  });
});

describe('unreadChannelIdsOf', () => {
  it('keeps channels whose last message comes after the read marker', () => {
    const ids = unreadChannelIdsOf({
      channels: [
        {
          channelId: 'new',
          lastMessageId: 'm-2',
          lastMessageAt: '2026-12-03T15:01:00.000Z',
          lastReadAt: '2026-12-03T15:00:00.000Z',
          lastReadMessageId: 'm-1',
        },
        {
          channelId: 'read',
          lastMessageId: 'm-9',
          lastMessageAt: '2026-12-03T15:00:00.000Z',
          lastReadAt: '2026-12-03T15:00:00.000Z',
          lastReadMessageId: 'm-9',
        },
      ],
    });
    expect([...ids]).toEqual(['new']);
  });

  it('is empty before the read state loads', () => {
    expect(unreadChannelIdsOf(undefined).size).toBe(0);
  });
});

describe('sameDropLine', () => {
  const before: DropLine = { kind: 'section', id: 's1', edge: 'before' };
  const root: DropLine = { kind: 'channels', sectionId: null };

  it('compares lines by value', () => {
    expect(sameDropLine(null, null)).toBe(true);
    expect(sameDropLine(before, { ...before })).toBe(true);
    expect(sameDropLine(root, { kind: 'channels', sectionId: null })).toBe(
      true,
    );
  });

  it('tells different lines apart', () => {
    expect(sameDropLine(before, null)).toBe(false);
    expect(sameDropLine(null, root)).toBe(false);
    expect(sameDropLine(before, { ...before, edge: 'after' })).toBe(false);
    expect(sameDropLine(before, { ...before, id: 's2' })).toBe(false);
    expect(sameDropLine(root, { kind: 'channels', sectionId: 's1' })).toBe(
      false,
    );
    expect(sameDropLine(before, root)).toBe(false);
  });
});

describe('sectionLineEdge', () => {
  it('gives the edge for the hovered section only', () => {
    const line: DropLine = { kind: 'section', id: 's1', edge: 'after' };
    expect(sectionLineEdge(line, 's1')).toBe('after');
    expect(sectionLineEdge(line, 's2')).toBeNull();
    expect(sectionLineEdge({ kind: 'channels', sectionId: 's1' }, 's1')).toBe(
      null,
    );
    expect(sectionLineEdge(null, 's1')).toBeNull();
  });
});

describe('showsChannelLine', () => {
  it('matches the list the channel would land in', () => {
    expect(showsChannelLine({ kind: 'channels', sectionId: 's1' }, 's1')).toBe(
      true,
    );
    expect(showsChannelLine({ kind: 'channels', sectionId: null }, null)).toBe(
      true,
    );
    expect(showsChannelLine({ kind: 'channels', sectionId: 's1' }, null)).toBe(
      false,
    );
    expect(
      showsChannelLine({ kind: 'section', id: 's1', edge: 'before' }, 's1'),
    ).toBe(false);
    expect(showsChannelLine(null, null)).toBe(false);
  });
});

describe('insertionFor', () => {
  const ids = ['s1', 's2', 's3'];

  it('draws nothing without a drag', () => {
    expect(insertionFor(null, 's1', ids)).toBeNull();
  });

  it('marks the edge a dragged section would land on', () => {
    const drag = { kind: 'section', id: 's1' } as const;
    expect(insertionFor(drag, 's3', ids)).toEqual({
      kind: 'section',
      id: 's3',
      edge: 'after',
    });
    expect(insertionFor({ kind: 'section', id: 's3' }, 's1', ids)).toEqual({
      kind: 'section',
      id: 's1',
      edge: 'before',
    });
    expect(insertionFor(drag, 's1', ids)).toBeNull();
    expect(insertionFor(drag, 'root', ids)).toBeNull();
  });

  it('marks the list a dragged channel would move to', () => {
    const drag = { kind: 'channel', id: 'c1', sectionId: 's1' } as const;
    expect(insertionFor(drag, 's2', ids)).toEqual({
      kind: 'channels',
      sectionId: 's2',
    });
    expect(insertionFor(drag, 'root', ids)).toEqual({
      kind: 'channels',
      sectionId: null,
    });
    expect(insertionFor(drag, 's1', ids)).toBeNull();
    expect(insertionFor({ ...drag, sectionId: null }, 'root', ids)).toBeNull();
  });
});

describe('allowDrop', () => {
  it('accepts a move for managers', () => {
    const preventDefault = vi.fn();
    const event = dragEvent({}, preventDefault);
    expect(allowDrop(event, true)).toBe(true);
    expect(preventDefault).toHaveBeenCalled();
    expect(event.dataTransfer.dropEffect).toBe('move');
  });

  it('leaves the event alone for members', () => {
    const preventDefault = vi.fn();
    const event = dragEvent({}, preventDefault);
    expect(allowDrop(event, false)).toBe(false);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(event.dataTransfer.dropEffect).toBe('none');
  });
});

describe('writeDrag and readDrag', () => {
  it('round-trips channel and section payloads', () => {
    const channel = { kind: 'channel', id: 'c1', sectionId: null } as const;
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const event = dragEvent({}, preventDefault, stopPropagation);
    writeDrag(event, channel);
    expect(stopPropagation).toHaveBeenCalled();
    expect(event.dataTransfer.effectAllowed).toBe('move');
    expect(event.dataTransfer.getData('text/plain')).toBe('c1');
    expect(readDrag(event)).toEqual(channel);
    expect(preventDefault).toHaveBeenCalled();

    const section = dragEvent();
    writeDrag(section, { kind: 'section', id: 's1' });
    expect(readDrag(section)).toEqual({ kind: 'section', id: 's1' });
  });

  it('ignores missing, broken or foreign data', () => {
    expect(readDrag(dragEvent())).toBeNull();
    expect(readDrag(dragEvent({ [MIME]: '{nope' }))).toBeNull();
    expect(readDrag(dragEvent({ [MIME]: '42' }))).toBeNull();
    expect(readDrag(dragEvent({ [MIME]: '{"kind":"section"}' }))).toBeNull();
    expect(
      readDrag(dragEvent({ [MIME]: '{"kind":"channel","id":"c1"}' })),
    ).toBeNull();
    expect(
      readDrag(dragEvent({ [MIME]: '{"kind":"user","id":"u1"}' })),
    ).toBeNull();
  });
});

describe('onSectionKey', () => {
  const ids = ['s1', 's2', 's3'];

  it('moves a section up or down past its neighbor', () => {
    const reorder = vi.fn();
    onSectionKey(keyEvent('ArrowUp'), 's2', ids, reorder);
    onSectionKey(keyEvent('ArrowDown'), 's2', ids, reorder);
    expect(reorder.mock.calls).toEqual([
      [['s2', 's1', 's3']],
      [['s1', 's3', 's2']],
    ]);
  });

  it('stops at the ends and ignores other keys', () => {
    const reorder = vi.fn();
    const firstPrevented = vi.fn();
    const otherPrevented = vi.fn();
    const first = keyEvent('ArrowUp', firstPrevented);
    const other = keyEvent('Enter', otherPrevented);
    onSectionKey(first, 's1', ids, reorder);
    onSectionKey(keyEvent('ArrowDown'), 's3', ids, reorder);
    onSectionKey(other, 's2', ids, reorder);
    expect(reorder).not.toHaveBeenCalled();
    expect(firstPrevented).toHaveBeenCalled();
    expect(otherPrevented).not.toHaveBeenCalled();
  });
});
