import { NotFoundException } from '@nestjs/common';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { GuildsService } from '../../guilds/guilds.service';
import {
  SteamApiClient,
  SteamPlayerSummary,
  SteamUnavailableError,
} from './steam-api.client';
import {
  ACTIVITY_SUMMARY_MAX_AGE_MS,
  REFRESH_BUDGET_MS,
  SteamDataService,
} from './steam-data.service';
import { SteamOwnedGame } from './steam-owned-game.entity';
import { SteamProfile } from './steam-profile.entity';

function profile(overrides: Partial<SteamProfile> = {}): SteamProfile {
  return {
    userId: 'user-1',
    steamId: '76561198000000001',
    personaName: 'Rowan',
    avatarUrl: null,
    profileUrl: 'https://steamcommunity.com/id/rowan/',
    visibilityState: 'public',
    gameId: null,
    gameName: null,
    lastSyncedAt: new Date(),
    gamesVisible: null,
    gamesSyncedAt: null,
    showOnProfile: true,
    linkedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

function summary(steamId: string): SteamPlayerSummary {
  return {
    steamId,
    personaName: 'Fresh',
    avatarUrl: null,
    profileUrl: null,
    visibility: 'public',
    gameId: '730',
    gameName: 'Counter-Strike 2',
  };
}

describe('SteamDataService', () => {
  const profileUpdates = { update: jest.fn() };
  const manager = {
    getRepository: jest.fn(() => profileUpdates),
  } as unknown as EntityManager;
  const dataSource = {
    transaction: jest.fn(
      async (work: (value: EntityManager) => Promise<unknown>) => work(manager),
    ),
  };
  const profiles = { findOne: jest.fn(), find: jest.fn() };
  const games = {};
  const api = {
    available: true,
    getPlayerSummaries: jest.fn(),
    getOwnedGames: jest.fn(),
  };
  const guilds = { memberIds: jest.fn(), sharesGuild: jest.fn() };
  let service: SteamDataService;

  beforeEach(() => {
    jest.clearAllMocks();
    api.available = true;
    service = new SteamDataService(
      dataSource as unknown as DataSource,
      profiles as unknown as Repository<SteamProfile>,
      games as unknown as Repository<SteamOwnedGame>,
      api as unknown as SteamApiClient,
      guilds as unknown as GuildsService,
    );
  });

  it('does not call Steam while cached summaries are fresh', async () => {
    const fresh = [profile()];

    const result = await service.freshProfiles(
      fresh,
      ACTIVITY_SUMMARY_MAX_AGE_MS,
    );

    expect(result).toBe(fresh);
    expect(api.getPlayerSummaries).not.toHaveBeenCalled();
  });

  it('refreshes only stale summaries, and marks unknown SteamIDs checked', async () => {
    const stale = profile({
      userId: 'user-2',
      steamId: '76561198000000002',
      lastSyncedAt: null,
    });
    const gone = profile({
      userId: 'user-3',
      steamId: '76561198000000003',
      lastSyncedAt: new Date(0),
    });
    api.getPlayerSummaries.mockResolvedValue([summary(stale.steamId)]);
    profiles.find.mockResolvedValue([]);

    await service.freshProfiles(
      [profile(), stale, gone],
      ACTIVITY_SUMMARY_MAX_AGE_MS,
    );

    expect(api.getPlayerSummaries).toHaveBeenCalledWith([
      stale.steamId,
      gone.steamId,
    ]);
    expect(profileUpdates.update).toHaveBeenCalledWith(
      { steamId: stale.steamId },
      expect.objectContaining({
        personaName: 'Fresh',
        gameName: 'Counter-Strike 2',
      }),
    );
    expect(profileUpdates.update).toHaveBeenCalledWith(
      { steamId: gone.steamId },
      { lastSyncedAt: expect.any(Date) },
    );
  });

  it('shares one Steam call between concurrent requests', async () => {
    let finish: (value: SteamPlayerSummary[]) => void = () => undefined;
    api.getPlayerSummaries.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    profiles.find.mockResolvedValue([]);
    const stale = profile({ lastSyncedAt: null });

    const first = service.freshProfiles([stale], ACTIVITY_SUMMARY_MAX_AGE_MS);
    const second = service.freshProfiles([stale], ACTIVITY_SUMMARY_MAX_AGE_MS);
    finish([summary(stale.steamId)]);
    await Promise.all([first, second]);

    expect(api.getPlayerSummaries).toHaveBeenCalledTimes(1);
  });

  it('serves the cache when Steam fails', async () => {
    api.getPlayerSummaries.mockRejectedValue(new SteamUnavailableError());
    const cached = [profile({ lastSyncedAt: null })];
    profiles.find.mockResolvedValue(cached);

    await expect(
      service.freshProfiles(cached, ACTIVITY_SUMMARY_MAX_AGE_MS),
    ).resolves.toBe(cached);
    expect(profileUpdates.update).not.toHaveBeenCalled();
  });

  it('stops waiting for a slow Steam after the refresh budget', async () => {
    jest.useFakeTimers();
    try {
      api.getPlayerSummaries.mockReturnValue(new Promise(() => undefined));
      const cached = [profile({ lastSyncedAt: null })];
      profiles.find.mockResolvedValue(cached);

      const pending = service.freshProfiles(
        cached,
        ACTIVITY_SUMMARY_MAX_AGE_MS,
      );
      await jest.advanceTimersByTimeAsync(REFRESH_BUDGET_MS);

      await expect(pending).resolves.toBe(cached);
    } finally {
      jest.useRealTimers();
    }
  });

  it('makes no call without an API key', async () => {
    api.available = false;
    const cached = [profile({ lastSyncedAt: null })];

    await expect(
      service.freshProfiles(cached, ACTIVITY_SUMMARY_MAX_AGE_MS),
    ).resolves.toBe(cached);
    expect(api.getPlayerSummaries).not.toHaveBeenCalled();
  });

  it('reports an unlinked user', async () => {
    profiles.findOne.mockResolvedValue(null);

    await expect(service.integrationFor('user-1')).resolves.toEqual({
      linked: false,
    });
  });

  it('reports a profile Steam never returned as of unknown visibility', async () => {
    profiles.findOne.mockResolvedValue(profile({ visibilityState: null }));

    const integration = await service.integrationFor('user-1');

    expect(integration).toMatchObject({
      linked: true,
      steamId: '76561198000000001',
      visibility: 'unknown',
    });
  });

  it.each([
    ['is hidden', { showOnProfile: false }, true],
    ['shares no guild', {}, false],
  ])(
    'hides the Steam profile of a member who %s',
    async (_label, overrides, shares) => {
      profiles.findOne.mockResolvedValue(
        profile({ userId: 'user-2', ...overrides }),
      );
      guilds.sharesGuild.mockResolvedValue(shares);

      await expect(
        service.memberProfile('user-1', 'user-2'),
      ).rejects.toBeInstanceOf(NotFoundException);
    },
  );

  it('lists what members are playing', async () => {
    guilds.memberIds.mockResolvedValue(['user-1', 'user-2']);
    profiles.find.mockResolvedValue([
      profile({ gameId: '730', gameName: 'Counter-Strike 2' }),
      profile({ userId: 'user-2', steamId: '76561198000000002' }),
    ]);

    const activity = await service.guildActivity('user-1', 'guild-1');

    expect(activity.members).toEqual([
      {
        userId: 'user-1',
        personaName: 'Rowan',
        profileUrl: 'https://steamcommunity.com/id/rowan/',
        playing: { gameId: '730', name: 'Counter-Strike 2' },
      },
      {
        userId: 'user-2',
        personaName: 'Rowan',
        profileUrl: 'https://steamcommunity.com/id/rowan/',
        playing: null,
      },
    ]);
  });
});
