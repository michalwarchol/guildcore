import type { Channel, ChannelTree } from '../../api/channels';
import { isParticipant, type GuildEvent } from '../../api/events';
import type { GuildMember } from '../../api/guilds';
import type { UnreadMentions } from '../../api/mentions';
import type { EventPart } from '../../api/messages';
import { isChannelUnread, type GuildReadState } from '../../api/read-state';
import type { GuildSteamActivity } from '../../api/steam';
import { eventStatus } from '../../events/event-time';

const SOON_MS = 24 * 3_600_000;

export type MissedChannel = {
  channel: Channel;
  mentionCount: number;
  /** The earliest unread mention; null when nobody mentioned the user. */
  oldestMentionId: string | null;
  lastMessageAt: string | null;
};

export type GameGroup = {
  gameId: string;
  name: string;
  members: GuildMember[];
};

export type Highlight =
  | { kind: 'event'; event: GuildEvent; live: boolean }
  | { kind: 'missed'; missed: MissedChannel }
  | { kind: 'playing'; game: GameGroup }
  | { kind: 'quiet' }
  /** Nothing to show, but something failed to load, so it may not be quiet. */
  | { kind: 'incomplete' };

export function textChannelsOf(tree: ChannelTree): Channel[] {
  return [
    ...tree.sections.flatMap((section) => section.channels),
    ...tree.channels,
  ].filter((channel) => channel.type === 'text');
}

export function greetingFor(now: Date): string {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) {
    return 'Good morning';
  }
  return hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** Channels with mentions first, then the most recently active. */
export function missedChannels(
  channels: Channel[],
  mentions: UnreadMentions | undefined,
  readState: GuildReadState | undefined,
): MissedChannel[] {
  const mentionsById = new Map(
    mentions?.channels.map((entry) => [entry.channelId, entry]),
  );
  const readById = new Map(
    readState?.channels.map((entry) => [entry.channelId, entry]),
  );
  return channels
    .filter(
      ({ id }) =>
        mentionsById.has(id) || isChannelUnread(readById.get(id) ?? null),
    )
    .map((channel) => {
      const mention = mentionsById.get(channel.id);
      return {
        channel,
        mentionCount: mention?.count ?? 0,
        oldestMentionId: mention?.oldestMessageId ?? null,
        lastMessageAt: readById.get(channel.id)?.lastMessageAt ?? null,
      };
    })
    .sort(
      (a, b) =>
        Number(b.mentionCount > 0) - Number(a.mentionCount > 0) ||
        (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''),
    );
}

/** Who is playing what, the most played game first. */
export function groupByGame(
  activity: GuildSteamActivity | undefined,
  members: GuildMember[],
): GameGroup[] {
  const memberById = new Map(members.map((member) => [member.id, member]));
  const groups = new Map<string, GameGroup>();
  for (const { userId, playing } of activity?.members ?? []) {
    const member = memberById.get(userId);
    if (!playing || !member) {
      continue;
    }
    const group = groups.get(playing.gameId);
    if (group) {
      group.members.push(member);
    } else {
      groups.set(playing.gameId, { ...playing, members: [member] });
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.members.length - a.members.length || a.name.localeCompare(b.name),
  );
}

export type HighlightInput = {
  /** In start order, without ended events. */
  events: GuildEvent[];
  missed: MissedChannel[];
  games: GameGroup[];
  currentUserId: string;
  now: Date;
  /** Whether everything the quiet state speaks for has loaded. */
  complete: boolean;
};

/** The one thing most worth doing now. */
export function pickHighlight({
  events,
  missed,
  games,
  currentUserId,
  now,
  complete,
}: HighlightInput): Highlight {
  const open = events.filter(
    (event) =>
      isParticipant(event, currentUserId) ||
      event.participants.length < event.maxSlots,
  );
  const live = open.find(
    (event) =>
      eventStatus(event.startsAt, event.durationMinutes, now) === 'live',
  );
  if (live) {
    return { kind: 'event', event: live, live: true };
  }
  const [firstMissed] = missed;
  if (firstMissed && firstMissed.mentionCount > 0) {
    return { kind: 'missed', missed: firstMissed };
  }
  const soon = open.find((event) => {
    const wait = new Date(event.startsAt).getTime() - now.getTime();
    return wait > 0 && wait <= SOON_MS;
  });
  if (soon) {
    return { kind: 'event', event: soon, live: false };
  }
  if (firstMissed) {
    return { kind: 'missed', missed: firstMissed };
  }
  if (games.length > 0) {
    return { kind: 'playing', game: games[0] };
  }
  return { kind: complete ? 'quiet' : 'incomplete' };
}

/** The event as its message records it, which is what an event card takes. */
export function eventPartOf(event: GuildEvent): EventPart {
  return {
    type: 'event',
    eventId: event.id,
    name: event.name,
    description: event.description,
    startsAt: event.startsAt,
    durationMinutes: event.durationMinutes,
    maxSlots: event.maxSlots,
  };
}
