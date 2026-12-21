import type { ChannelTree } from '../../api/channels';
import type { GuildEvent } from '../../api/events';
import type { GuildMemberList } from '../../api/guilds';
import type { MessageAuthor } from '../../api/messages';

export const guildId = 'guild-1';

export function person(id: string, displayName: string): MessageAuthor {
  return { id, username: id, displayName, avatarUrl: null };
}

export function guildEvent(
  id: string,
  overrides: Partial<GuildEvent> = {},
): GuildEvent {
  const startsAt =
    overrides.startsAt ?? new Date(Date.now() + 24 * 3_600_000).toISOString();
  const durationMinutes = overrides.durationMinutes ?? 120;
  return {
    id,
    guildId,
    channelId: 'channel-1',
    messageId: `message-${id}`,
    creator: person('host', 'Zara Owner'),
    name: `Event ${id}`,
    description: '',
    startsAt,
    durationMinutes,
    endsAt: new Date(
      new Date(startsAt).getTime() + durationMinutes * 60_000,
    ).toISOString(),
    maxSlots: 5,
    participants: [person('host', 'Zara Owner')],
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

export const channelTree: ChannelTree = {
  canManage: true,
  sections: [],
  channels: [
    {
      id: 'channel-1',
      guildId,
      sectionId: null,
      name: 'raids',
      type: 'text',
      emoji: '⚔️',
      gameTag: null,
      position: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
};

export function memberList(canManageMembers: boolean): GuildMemberList {
  return {
    ownerId: 'host',
    canManageMembers,
    viewerTier: canManageMembers ? 'moderator' : 'member',
    offline: [],
    online: [
      {
        id: 'host',
        username: 'zara',
        displayName: 'Zara Owner',
        avatarUrl: null,
        joinedAt: '2026-01-01T00:00:00.000Z',
        tier: 'administrator',
      },
      {
        id: 'ada',
        username: 'ada',
        displayName: 'Ada Member',
        avatarUrl: null,
        joinedAt: '2026-01-02T00:00:00.000Z',
        tier: 'member',
      },
    ],
  };
}
