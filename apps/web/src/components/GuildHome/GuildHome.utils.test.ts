import { describe, expect, it } from 'vitest';
import { allMembers } from '../../api/guilds';
import {
  channelTree,
  guildEvent,
  memberList,
  person,
} from '../EventSection/event-fixtures';
import {
  mention,
  playing,
  readEntry,
  textChannel,
} from './guild-home-fixtures';
import {
  greetingFor,
  groupByGame,
  missedChannels,
  pickHighlight,
  textChannelsOf,
  type HighlightInput,
} from './GuildHome.utils';

const now = new Date('2026-12-11T12:00:00.000Z');
const hours = (count: number): string =>
  new Date(now.getTime() + count * 3_600_000).toISOString();

const general = textChannel('general', 'general');
const raids = textChannel('raids', 'raids');
const loot = textChannel('loot', 'loot');

const live = guildEvent('live', { startsAt: hours(-1) });
const soon = guildEvent('soon', { startsAt: hours(2) });
const unread = missedChannels([general], undefined, {
  channels: [readEntry('general', hours(-1))],
});
const mentioned = missedChannels(
  [raids],
  { channels: [mention('raids', 2)] },
  undefined,
);
const games = groupByGame(
  { members: [playing('ada', 'Dota 2')] },
  allMembers(memberList(false)),
);

function pick(input: Partial<HighlightInput>) {
  return pickHighlight({
    events: [],
    missed: [],
    games: [],
    currentUserId: 'ada',
    now,
    complete: true,
    ...input,
  });
}

describe('pickHighlight', () => {
  it('goes from live events down to a quiet hall', () => {
    expect(
      pick({ events: [live, soon], missed: mentioned, games }),
    ).toMatchObject({ kind: 'event', event: live, live: true });
    expect(pick({ events: [soon], missed: mentioned, games })).toMatchObject({
      kind: 'missed',
      missed: { mentionCount: 2, oldestMentionId: 'mention-raids' },
    });
    expect(pick({ events: [soon], missed: unread, games })).toMatchObject({
      kind: 'event',
      event: soon,
      live: false,
    });
    expect(pick({ missed: unread, games })).toMatchObject({
      kind: 'missed',
      missed: { channel: general, mentionCount: 0 },
    });
    expect(pick({ games })).toMatchObject({ kind: 'playing' });
    expect(pick({})).toEqual({ kind: 'quiet' });
  });

  it('does not call the hall quiet when something failed to load', () => {
    expect(pick({ complete: false })).toEqual({ kind: 'incomplete' });
  });

  it('skips full events unless the user is going', () => {
    const full = { startsAt: hours(-1), maxSlots: 1 };
    expect(pick({ events: [guildEvent('full', full)] }).kind).toBe('quiet');
    expect(
      pick({
        events: [
          guildEvent('full', { ...full, participants: [person('ada', 'Ada')] }),
        ],
      }).kind,
    ).toBe('event');
  });

  it('only highlights events starting within a day', () => {
    expect(
      pick({ events: [guildEvent('a', { startsAt: hours(24) })] }).kind,
    ).toBe('event');
    expect(
      pick({ events: [guildEvent('a', { startsAt: hours(24.1) })] }).kind,
    ).toBe('quiet');
  });
});

describe('missedChannels', () => {
  it('puts mentions first, then the latest activity, and drops read channels', () => {
    const quiet = textChannel('quiet', 'quiet');
    const missed = missedChannels(
      [general, loot, raids, quiet],
      { channels: [mention('raids', 1), mention('removed', 3)] },
      {
        channels: [
          readEntry('general', hours(-3)),
          readEntry('loot', hours(-1)),
          readEntry('raids', hours(-5)),
          readEntry('quiet', null),
        ],
      },
    );
    expect(missed.map((entry) => entry.channel.name)).toEqual([
      'raids',
      'loot',
      'general',
    ]);
  });
});

describe('groupByGame', () => {
  it('puts the most played game first and skips idle and unknown people', () => {
    const [host, ada] = allMembers(memberList(false));
    const third = { ...ada, id: 'third' };
    const groups = groupByGame(
      {
        members: [
          playing('host', 'CS2'),
          playing('ada', 'Dota 2'),
          playing('third', 'Dota 2'),
          playing('stranger', 'CS2'),
          playing('host', null),
        ],
      },
      [host, ada, third],
    );
    expect(groups.map((game) => [game.name, game.members.length])).toEqual([
      ['Dota 2', 2],
      ['CS2', 1],
    ]);
  });
});

it('greets by the local time of day', () => {
  const at = (hour: number): string =>
    greetingFor(new Date(2026, 11, 11, hour));
  expect([4, 5, 11, 12, 17, 18].map(at)).toEqual([
    'Good evening',
    'Good morning',
    'Good morning',
    'Good afternoon',
    'Good afternoon',
    'Good evening',
  ]);
});

it('lists text channels in sidebar order', () => {
  const tree = {
    ...channelTree,
    channels: [general, { ...loot, type: 'voice' as const }],
    sections: [
      {
        id: 's',
        guildId: 'guild-1',
        name: 'S',
        position: 0,
        channels: [raids],
      },
    ],
  };
  expect(textChannelsOf(tree)).toEqual([raids, general]);
});
