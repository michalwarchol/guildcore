import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { GuildsService } from '../../guilds/guilds.service';
import {
  SteamApiClient,
  SteamLibraryGame,
  SteamPlayerSummary,
} from './steam-api.client';
import { SteamOwnedGame } from './steam-owned-game.entity';
import { SteamProfile } from './steam-profile.entity';
import {
  GuildSteamActivityResponseDto,
  MemberSteamProfileResponseDto,
  SteamGameDto,
  SteamGamesDto,
  SteamIntegrationResponseDto,
  SteamLibraryStatus,
  SteamPlayingDto,
  SteamVisibilityResponse,
} from './steam.dto';

export const SETTINGS_SUMMARY_MAX_AGE_MS = 10 * 60 * 1000;
export const ACTIVITY_SUMMARY_MAX_AGE_MS = 2 * 60 * 1000;
export const LIBRARY_MAX_AGE_MS = 6 * 60 * 60 * 1000;
export const REFRESH_BUDGET_MS = 3_000;
const RECENT_LIMIT = 5;
const SHARED_LIMIT = 20;
const INSERT_CHUNK = 500;

/**
 * Keeps cached Steam data fresh enough for each view. Refreshes happen on
 * demand, are shared between concurrent requests, and never hold a response
 * longer than the refresh budget: when Steam is slow or down, the cache is
 * served as is.
 */
@Injectable()
export class SteamDataService {
  private readonly logger = new Logger(SteamDataService.name);
  private readonly summariesInFlight = new Map<string, Promise<void>>();
  private readonly librariesInFlight = new Map<string, Promise<void>>();

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(SteamProfile)
    private readonly profiles: Repository<SteamProfile>,
    @InjectRepository(SteamOwnedGame)
    private readonly games: Repository<SteamOwnedGame>,
    private readonly api: SteamApiClient,
    private readonly guilds: GuildsService,
  ) {}

  async integrationFor(userId: string): Promise<SteamIntegrationResponseDto> {
    const cached = await this.profiles.findOne({ where: { userId } });
    if (!cached) {
      return { linked: false };
    }
    const [profile] = await this.freshProfiles(
      [cached],
      SETTINGS_SUMMARY_MAX_AGE_MS,
    );
    return {
      linked: true,
      steamId: profile.steamId,
      personaName: profile.personaName,
      avatarUrl: profile.avatarUrl,
      profileUrl: profile.profileUrl,
      visibility: visibilityOf(profile),
      showOnProfile: profile.showOnProfile,
      linkedAt: profile.linkedAt.toISOString(),
      lastSyncedAt: profile.lastSyncedAt?.toISOString() ?? null,
    };
  }

  async guildActivity(
    callerId: string,
    guildId: string,
  ): Promise<GuildSteamActivityResponseDto> {
    const memberIds = await this.guilds.memberIds(callerId, guildId);
    if (memberIds.length === 0) {
      return { members: [] };
    }
    const cached = await this.profiles.find({
      where: { userId: In(memberIds), showOnProfile: true },
    });
    const profiles = await this.freshProfiles(
      cached,
      ACTIVITY_SUMMARY_MAX_AGE_MS,
    );
    return {
      members: profiles.map((profile) => ({
        userId: profile.userId,
        personaName: profile.personaName,
        profileUrl: profile.profileUrl,
        playing: playingOf(profile),
      })),
    };
  }

  /**
   * A member's Steam profile as `callerId` may see it: their own, or that of
   * someone they share a guild with who shows it. Anything else is not found.
   */
  async memberProfile(
    callerId: string,
    targetId: string,
  ): Promise<MemberSteamProfileResponseDto> {
    const target = await this.profiles.findOne({ where: { userId: targetId } });
    const self = callerId === targetId;
    if (
      !target ||
      (!self &&
        (!target.showOnProfile ||
          !(await this.guilds.sharesGuild(callerId, targetId))))
    ) {
      throw new NotFoundException('Steam profile not found');
    }
    const viewer = self
      ? null
      : await this.profiles.findOne({ where: { userId: callerId } });
    const [[profile], refreshedTarget, refreshedViewer] = await Promise.all([
      this.freshProfiles([target], ACTIVITY_SUMMARY_MAX_AGE_MS),
      this.freshLibrary(target),
      viewer ? this.freshLibrary(viewer) : Promise.resolve(null),
    ]);
    const status = this.libraryStatus(refreshedTarget);
    const viewerLibrary = self
      ? null
      : refreshedViewer
        ? this.libraryStatus(refreshedViewer)
        : 'not_linked';
    const games: SteamGamesDto = {
      status,
      recent: status === 'visible' ? await this.recentGames(targetId) : [],
      shared:
        status === 'visible' && viewerLibrary === 'visible'
          ? await this.sharedGames(targetId, callerId)
          : [],
      viewerLibrary,
    };
    return {
      profile: {
        personaName: profile.personaName,
        avatarUrl: profile.avatarUrl,
        profileUrl: profile.profileUrl,
        visibility: visibilityOf(profile),
        playing: playingOf(profile),
      },
      games,
    };
  }

  /** Re-reads the profiles after refreshing the ones older than `maxAgeMs`. */
  async freshProfiles(
    profiles: SteamProfile[],
    maxAgeMs: number,
  ): Promise<SteamProfile[]> {
    if (profiles.length === 0 || !this.api.available) {
      return profiles;
    }
    const now = Date.now();
    const stale = profiles.filter((profile) =>
      isStale(profile.lastSyncedAt, maxAgeMs, now),
    );
    if (stale.length === 0) {
      return profiles;
    }
    const waiting = new Set<Promise<void>>();
    const toFetch: string[] = [];
    for (const profile of stale) {
      const pending = this.summariesInFlight.get(profile.steamId);
      if (pending) {
        waiting.add(pending);
      } else {
        toFetch.push(profile.steamId);
      }
    }
    if (toFetch.length > 0) {
      waiting.add(
        this.track(this.summariesInFlight, toFetch, () =>
          this.syncSummaries(toFetch),
        ),
      );
    }
    await withinBudget(Promise.all(waiting), REFRESH_BUDGET_MS);
    return this.profiles.find({
      where: { userId: In(profiles.map((profile) => profile.userId)) },
      order: { userId: 'ASC' },
    });
  }

  private async freshLibrary(profile: SteamProfile): Promise<SteamProfile> {
    if (
      !this.api.available ||
      !isStale(profile.gamesSyncedAt, LIBRARY_MAX_AGE_MS, Date.now())
    ) {
      return profile;
    }
    const pending =
      this.librariesInFlight.get(profile.userId) ??
      this.track(this.librariesInFlight, [profile.userId], () =>
        this.syncLibrary(profile),
      );
    await withinBudget(pending, REFRESH_BUDGET_MS);
    return (
      (await this.profiles.findOne({ where: { userId: profile.userId } })) ??
      profile
    );
  }

  private libraryStatus(profile: SteamProfile): SteamLibraryStatus {
    if (profile.gamesVisible === null) {
      return 'unavailable';
    }
    return profile.gamesVisible ? 'visible' : 'private';
  }

  private async recentGames(userId: string): Promise<SteamGameDto[]> {
    const rows = await this.games
      .createQueryBuilder('game')
      .where('game.user_id = :userId', { userId })
      .andWhere('game.playtime_2weeks_minutes > 0')
      .orderBy('game.playtime_2weeks_minutes', 'DESC')
      .addOrderBy('game.name', 'ASC')
      .limit(RECENT_LIMIT)
      .getMany();
    return rows.map(toGameDto);
  }

  private async sharedGames(
    targetId: string,
    viewerId: string,
  ): Promise<SteamGameDto[]> {
    const rows = await this.games
      .createQueryBuilder('game')
      .innerJoin(
        SteamOwnedGame,
        'mine',
        'mine.app_id = game.app_id AND mine.user_id = :viewerId',
        { viewerId },
      )
      .where('game.user_id = :targetId', { targetId })
      .orderBy('game.playtime_minutes + mine.playtime_minutes', 'DESC')
      .addOrderBy('game.name', 'ASC')
      .limit(SHARED_LIMIT)
      .getMany();
    return rows.map(toGameDto);
  }

  private async syncSummaries(steamIds: string[]): Promise<void> {
    let summaries: SteamPlayerSummary[];
    try {
      summaries = await this.api.getPlayerSummaries(steamIds);
    } catch {
      this.logger.warn(`Steam summaries unavailable for ${steamIds.length}`);
      return;
    }
    const syncedAt = new Date();
    const byId = new Map(
      summaries.map((summary) => [summary.steamId, summary]),
    );
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(SteamProfile);
      for (const steamId of steamIds) {
        const summary = byId.get(steamId);
        // A SteamID Steam no longer returns still counts as checked, so it is
        // not asked for again on every request.
        await repository.update(
          { steamId },
          summary
            ? {
                personaName: summary.personaName,
                avatarUrl: summary.avatarUrl,
                profileUrl: summary.profileUrl,
                visibilityState: summary.visibility,
                gameId: summary.gameId,
                gameName: summary.gameName,
                lastSyncedAt: syncedAt,
              }
            : { lastSyncedAt: syncedAt },
        );
      }
    });
  }

  private async syncLibrary(profile: SteamProfile): Promise<void> {
    let library: SteamLibraryGame[] | 'private';
    try {
      library = await this.api.getOwnedGames(profile.steamId);
    } catch {
      this.logger.warn('Steam library unavailable');
      return;
    }
    await this.dataSource.transaction(async (manager) => {
      const games = manager.getRepository(SteamOwnedGame);
      await games.delete({ userId: profile.userId });
      if (library !== 'private') {
        const rows = library.map((game) => ({
          userId: profile.userId,
          ...game,
        }));
        for (let start = 0; start < rows.length; start += INSERT_CHUNK) {
          await games.insert(rows.slice(start, start + INSERT_CHUNK));
        }
      }
      await manager.getRepository(SteamProfile).update(
        { userId: profile.userId },
        {
          gamesVisible: library !== 'private',
          gamesSyncedAt: new Date(),
        },
      );
    });
  }

  /** Registers one shared refresh under every key until it settles. */
  private track(
    inFlight: Map<string, Promise<void>>,
    keys: string[],
    run: () => Promise<void>,
  ): Promise<void> {
    const pending = run().catch(() => undefined);
    for (const key of keys) {
      inFlight.set(key, pending);
    }
    void pending.finally(() => {
      for (const key of keys) {
        if (inFlight.get(key) === pending) {
          inFlight.delete(key);
        }
      }
    });
    return pending;
  }
}

export function steamIconUrl(
  appId: number,
  iconHash: string | null,
): string | null {
  return iconHash
    ? `https://media.steampowered.com/steamcommunity/public/images/apps/${appId}/${iconHash}.jpg`
    : null;
}

function toGameDto(game: SteamOwnedGame): SteamGameDto {
  return {
    appId: game.appId,
    name: game.name,
    iconUrl: steamIconUrl(game.appId, game.iconHash),
    playtimeMinutes: game.playtimeMinutes,
    playtime2WeeksMinutes: game.playtime2WeeksMinutes,
  };
}

function visibilityOf(profile: SteamProfile): SteamVisibilityResponse {
  return profile.visibilityState ?? 'unknown';
}

function playingOf(profile: SteamProfile): SteamPlayingDto | null {
  return profile.gameId && profile.gameName
    ? { gameId: profile.gameId, name: profile.gameName }
    : null;
}

function isStale(
  syncedAt: Date | null,
  maxAgeMs: number,
  now: number,
): boolean {
  return !syncedAt || now - syncedAt.getTime() >= maxAgeMs;
}

/** Waits for `work`, but no longer than `ms`; the work itself carries on. */
async function withinBudget(work: Promise<unknown>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  try {
    await Promise.race([work.then(() => undefined), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
