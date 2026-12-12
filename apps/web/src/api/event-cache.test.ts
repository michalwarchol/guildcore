import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  applyEvent,
  dropEnded,
  eventQueryKey,
  forgetEvent,
  guildEventsQueryKey,
  removeEvent,
  upsertEvent,
} from './event-cache';
import type { GuildEvent } from './events';

function event(id: string, startsAt: string, endsAt = startsAt): GuildEvent {
  return {
    id,
    guildId: 'guild-1',
    channelId: 'channel-1',
    messageId: `message-${id}`,
    creator: {
      id: 'user-1',
      username: 'ada',
      displayName: 'Ada',
      avatarUrl: null,
    },
    name: `Event ${id}`,
    description: '',
    startsAt,
    durationMinutes: 60,
    endsAt,
    maxSlots: 5,
    participants: [],
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('event cache helpers', () => {
  it('keeps the list in start order and replaces older copies', () => {
    const late = event('b', '2026-12-13T20:00:00.000Z');
    const early = event('a', '2026-12-12T20:00:00.000Z');
    const list = upsertEvent(upsertEvent(undefined, late), early);
    expect(list.map((item) => item.id)).toEqual(['a', 'b']);
    const renamed = { ...late, name: 'Renamed' };
    expect(upsertEvent(list, renamed)).toEqual([early, renamed]);
    expect(removeEvent(list, 'a')).toEqual([late]);
    expect(removeEvent(undefined, 'a')).toBeUndefined();
  });

  it('drops events that have ended', () => {
    const list = [
      event('a', '2026-12-11T10:00:00.000Z', '2026-12-11T11:00:00.000Z'),
      event('b', '2026-12-11T11:30:00.000Z', '2026-12-11T13:00:00.000Z'),
    ];
    expect(
      dropEnded(list, new Date('2026-12-11T12:00:00.000Z')).map((e) => e.id),
    ).toEqual(['b']);
  });

  it('writes an event into the single cache and a loaded guild list', () => {
    const queryClient = new QueryClient();
    const first = event('a', '2026-12-12T20:00:00.000Z');
    applyEvent(queryClient, first);
    expect(queryClient.getQueryData(eventQueryKey('a'))).toEqual(first);
    // No list is loaded yet, so none is created.
    expect(
      queryClient.getQueryData(guildEventsQueryKey('guild-1')),
    ).toBeUndefined();

    queryClient.setQueryData(guildEventsQueryKey('guild-1'), []);
    applyEvent(queryClient, first);
    expect(queryClient.getQueryData(guildEventsQueryKey('guild-1'))).toEqual([
      first,
    ]);

    forgetEvent(queryClient, first);
    expect(queryClient.getQueryData(guildEventsQueryKey('guild-1'))).toEqual(
      [],
    );
    expect(queryClient.getQueryData(eventQueryKey('a'))).toBeUndefined();
  });
});
