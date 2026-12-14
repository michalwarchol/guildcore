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
    pinnedAt: null,
    pinnedBy: null,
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

  it('offers only copy on a deleted account’s message', () => {
    const options = messageMenuOptions(
      message({ author: null }),
      'user-1',
      handlers,
    );

    expect(options?.map((option) => option.id)).toEqual(['copy']);
  });

  describe('on an event message', () => {
    const event = {
      type: 'event' as const,
      eventId: 'event-1',
      name: 'Raid night',
      description: '',
      startsAt: '2026-12-12T20:00:00.000Z',
      durationMinutes: 60,
      maxSlots: 5,
    };
    const eventMessage = message({ parts: [event] });
    const before = new Date('2026-12-12T19:59:00.000Z');
    const started = new Date('2026-12-12T20:00:00.000Z');

    it('lets the creator update or remove the event, and nothing else', () => {
      const onUpdateEvent = vi.fn();
      const onRemoveEvent = vi.fn();
      const options = messageMenuOptions(
        eventMessage,
        'user-1',
        { ...handlers, onUpdateEvent, onRemoveEvent },
        before,
      );
      expect(options?.map((option) => option.label)).toEqual([
        'Update event',
        'Remove event',
      ]);
      options?.[0]?.onClick('update-event');
      expect(onUpdateEvent).toHaveBeenCalledWith(eventMessage, event);
      options?.[1]?.onClick('remove-event');
      expect(onRemoveEvent).toHaveBeenCalledWith(eventMessage, event);
    });

    it('lets a manager update and remove anyone’s event', () => {
      expect(
        messageMenuOptions(
          eventMessage,
          'user-2',
          {
            ...handlers,
            onUpdateEvent: vi.fn(),
            onRemoveEvent: vi.fn(),
            canManageEvents: true,
          },
          before,
        )?.map((option) => option.id),
      ).toEqual(['update-event', 'remove-event']);
    });

    it('only offers removal once the event has started', () => {
      expect(
        messageMenuOptions(
          eventMessage,
          'user-1',
          { ...handlers, onUpdateEvent: vi.fn(), onRemoveEvent: vi.fn() },
          started,
        )?.map((option) => option.id),
      ).toEqual(['remove-event']);
    });

    it('leaves a deleted account’s event to managers', () => {
      const orphan = message({ parts: [event], author: null });
      const eventHandlers = {
        ...handlers,
        onUpdateEvent: vi.fn(),
        onRemoveEvent: vi.fn(),
      };

      expect(
        messageMenuOptions(orphan, 'user-1', eventHandlers, before),
      ).toBeUndefined();
      expect(
        messageMenuOptions(
          orphan,
          'user-2',
          { ...eventHandlers, canManageEvents: true },
          before,
        )?.map((option) => option.id),
      ).toEqual(['update-event', 'remove-event']);
    });

    it('offers nothing to other members', () => {
      expect(
        messageMenuOptions(
          eventMessage,
          'user-2',
          { ...handlers, onUpdateEvent: vi.fn(), onRemoveEvent: vi.fn() },
          before,
        ),
      ).toBeUndefined();
    });
  });

  describe('pinning', () => {
    const pinHandlers = { ...handlers, onPin: vi.fn(), onUnpin: vi.fn() };
    const pinned = message({
      pinnedAt: '2026-12-04T10:00:00.000Z',
      pinnedBy: null,
    });

    it('lets anyone pin someone else’s message', () => {
      const options = messageMenuOptions(message(), 'user-2', pinHandlers);

      expect(options?.map((option) => option.label)).toEqual([
        'Copy text',
        'Pin message',
      ]);
      options?.[1]?.onClick('pin');
      expect(pinHandlers.onPin).toHaveBeenCalledWith(message());
    });

    it('puts pinning before the divider on your own message', () => {
      const options = messageMenuOptions(message(), 'user-1', pinHandlers);

      expect(options?.map((option) => option.id)).toEqual([
        'edit',
        'copy',
        'pin',
        'remove',
      ]);
      expect(options?.[1]?.divider).toBeFalsy();
      expect(options?.[2]?.divider).toBe(true);
    });

    it('offers unpin on a pinned message', () => {
      const options = messageMenuOptions(pinned, 'user-2', pinHandlers);

      expect(options?.map((option) => option.label)).toEqual([
        'Copy text',
        'Unpin message',
      ]);
      options?.[1]?.onClick('unpin');
      expect(pinHandlers.onUnpin).toHaveBeenCalledWith(pinned);
    });

    it('lets every member pin an event, and managers still manage it', () => {
      const eventMessage = message({
        parts: [
          {
            type: 'event',
            eventId: 'event-1',
            name: 'Raid night',
            description: '',
            startsAt: '2026-12-12T20:00:00.000Z',
            durationMinutes: 60,
            maxSlots: 5,
          },
        ],
      });
      const before = new Date('2026-12-12T19:00:00.000Z');
      const eventHandlers = {
        ...pinHandlers,
        onUpdateEvent: vi.fn(),
        onRemoveEvent: vi.fn(),
      };

      expect(
        messageMenuOptions(eventMessage, 'user-2', eventHandlers, before)?.map(
          (option) => option.id,
        ),
      ).toEqual(['pin']);
      const creator = messageMenuOptions(
        eventMessage,
        'user-1',
        eventHandlers,
        before,
      );
      expect(creator?.map((option) => option.id)).toEqual([
        'pin',
        'update-event',
        'remove-event',
      ]);
      expect(creator?.[0]?.divider).toBe(true);
    });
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
