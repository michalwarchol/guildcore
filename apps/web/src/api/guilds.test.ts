import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  allMembers,
  applyPresence,
  guildMembersQueryKey,
  type GuildMember,
  type GuildMemberList,
  type MemberTier,
} from './guilds';

function member(
  id: string,
  displayName: string,
  tier: MemberTier = 'member',
): GuildMember {
  return {
    id,
    username: id,
    displayName,
    avatarUrl: null,
    joinedAt: '2026-01-01T00:00:00.000Z',
    tier,
  };
}

function cached(online: GuildMember[], offline: GuildMember[]) {
  const client = new QueryClient();
  client.setQueryData<GuildMemberList>(guildMembersQueryKey('guild-1'), {
    ownerId: 'zara',
    canManageMembers: true,
    viewerTier: 'administrator',
    online,
    offline,
  });
  const ids = () => {
    const list = client.getQueryData<GuildMemberList>(
      guildMembersQueryKey('guild-1'),
    );
    return [
      list?.online.map((entry) => entry.id),
      list?.offline.map((entry) => entry.id),
    ];
  };
  return { client, ids };
}

describe('applyPresence', () => {
  it('inserts a member coming online by tier, then name', () => {
    const { client, ids } = cached(
      [member('zara', 'Zara', 'administrator'), member('ada', 'Ada')],
      [member('mia', 'Mia', 'moderator'), member('bea', 'Bea')],
    );

    expect(
      applyPresence(client, 'guild-1', {
        guildId: 'guild-1',
        userId: 'mia',
        status: 'online',
      }),
    ).toBe(true);
    expect(
      applyPresence(client, 'guild-1', {
        guildId: 'guild-1',
        userId: 'bea',
        status: 'online',
      }),
    ).toBe(true);
    expect(ids()).toEqual([['zara', 'mia', 'ada', 'bea'], []]);
  });

  it('moves a member going offline into the offline list in order', () => {
    const { client, ids } = cached(
      [member('zara', 'Zara', 'administrator'), member('bea', 'Bea')],
      [member('ada', 'Ada'), member('cy', 'Cy')],
    );

    applyPresence(client, 'guild-1', {
      guildId: 'guild-1',
      userId: 'bea',
      status: 'offline',
    });
    expect(ids()).toEqual([['zara'], ['ada', 'bea', 'cy']]);
  });

  it('leaves a member already in the right list alone', () => {
    const { client, ids } = cached([member('ada', 'Ada')], []);

    expect(
      applyPresence(client, 'guild-1', {
        guildId: 'guild-1',
        userId: 'ada',
        status: 'online',
      }),
    ).toBe(true);
    expect(ids()).toEqual([['ada'], []]);
  });

  it('reports a member missing from the cached list', () => {
    const { client } = cached([member('ada', 'Ada')], []);

    expect(
      applyPresence(client, 'guild-1', {
        guildId: 'guild-1',
        userId: 'newcomer',
        status: 'online',
      }),
    ).toBe(false);
    expect(
      applyPresence(new QueryClient(), 'guild-1', {
        guildId: 'guild-1',
        userId: 'ada',
        status: 'online',
      }),
    ).toBe(false);
  });
});

describe('allMembers', () => {
  it('lists online members before offline ones', () => {
    expect(
      allMembers({
        ownerId: 'ada',
        canManageMembers: false,
        viewerTier: 'member',
        online: [member('bea', 'Bea')],
        offline: [member('ada', 'Ada')],
      }).map((entry) => entry.id),
    ).toEqual(['bea', 'ada']);
    expect(allMembers(undefined)).toEqual([]);
  });
});
