import type { QueryClient } from '@tanstack/react-query';
import type { GuildEvent } from './events';

export function guildEventsQueryKey(guildId: string): readonly string[] {
  return ['guilds', guildId, 'events'];
}

export function eventQueryKey(eventId: string): readonly string[] {
  return ['events', eventId];
}

/** Puts an event into a list kept in start order, replacing an older copy. */
export function upsertEvent(
  list: GuildEvent[] | undefined,
  event: GuildEvent,
): GuildEvent[] {
  const rest = (list ?? []).filter((item) => item.id !== event.id);
  return [...rest, event].sort(byStart);
}

export function removeEvent(
  list: GuildEvent[] | undefined,
  eventId: string,
): GuildEvent[] | undefined {
  return list?.filter((item) => item.id !== eventId);
}

/** Drops events whose end has passed; the server only lists the rest. */
export function dropEnded(list: GuildEvent[], now: Date): GuildEvent[] {
  return list.filter((event) => new Date(event.endsAt) > now);
}

/** Writes a fresh copy of an event into every cache that holds it. */
export function applyEvent(queryClient: QueryClient, event: GuildEvent): void {
  queryClient.setQueryData<GuildEvent>(eventQueryKey(event.id), event);
  const listKey = guildEventsQueryKey(event.guildId);
  if (queryClient.getQueryData(listKey) !== undefined) {
    queryClient.setQueryData<GuildEvent[]>(listKey, (current) =>
      upsertEvent(current, event),
    );
  }
}

export function forgetEvent(
  queryClient: QueryClient,
  event: { id: string; guildId: string },
): void {
  queryClient.setQueryData<GuildEvent[]>(
    guildEventsQueryKey(event.guildId),
    (current) => removeEvent(current, event.id),
  );
  queryClient.removeQueries({ queryKey: eventQueryKey(event.id) });
}

function byStart(a: GuildEvent, b: GuildEvent): number {
  return a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id);
}
