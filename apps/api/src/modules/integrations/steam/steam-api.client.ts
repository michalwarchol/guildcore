import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const API_BASE = 'https://api.steampowered.com';
const SUMMARIES_PER_CALL = 100;
const REQUEST_TIMEOUT_MS = 5_000;
const RETRY_BASE_MS = 250;
const PUBLIC_VISIBILITY = 3;

export interface SteamPlayerSummary {
  steamId: string;
  personaName: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  visibility: 'public' | 'private';
  gameId: string | null;
  gameName: string | null;
}

export interface SteamLibraryGame {
  appId: number;
  name: string;
  iconHash: string | null;
  playtimeMinutes: number;
  playtime2WeeksMinutes: number;
  lastPlayedAt: Date | null;
}

/** Steam could not answer: no API key, a timeout, or an error response. */
export class SteamUnavailableError extends Error {}

interface RawSummary {
  steamid?: unknown;
  personaname?: unknown;
  avatarfull?: unknown;
  profileurl?: unknown;
  communityvisibilitystate?: unknown;
  gameid?: unknown;
  gameextrainfo?: unknown;
}

interface RawOwnedGame {
  appid?: unknown;
  name?: unknown;
  img_icon_url?: unknown;
  playtime_forever?: unknown;
  playtime_2weeks?: unknown;
  rtime_last_played?: unknown;
}

/**
 * The Steam Web API calls Guildcore uses. The key stays on the server; every
 * call has a timeout and one retry, and failures surface as
 * `SteamUnavailableError` so callers can fall back to cached data.
 */
@Injectable()
export class SteamApiClient {
  constructor(private readonly config: ConfigService) {}

  get available(): boolean {
    return Boolean(this.key());
  }

  async getPlayerSummaries(
    steamIds: readonly string[],
  ): Promise<SteamPlayerSummary[]> {
    const summaries: SteamPlayerSummary[] = [];
    for (let start = 0; start < steamIds.length; start += SUMMARIES_PER_CALL) {
      const chunk = steamIds.slice(start, start + SUMMARIES_PER_CALL);
      const body = await this.get('ISteamUser/GetPlayerSummaries/v2/', {
        steamids: chunk.join(','),
      });
      const players = readArray(readObject(body, 'response'), 'players');
      for (const player of players as RawSummary[]) {
        const summary = toSummary(player);
        if (summary) {
          summaries.push(summary);
        }
      }
    }
    return summaries;
  }

  /** The public library, or `'private'` when Steam hides its game details. */
  async getOwnedGames(
    steamId: string,
  ): Promise<SteamLibraryGame[] | 'private'> {
    const body = await this.get('IPlayerService/GetOwnedGames/v1/', {
      steamid: steamId,
      include_appinfo: '1',
      include_played_free_games: '1',
    });
    const response = readObject(body, 'response');
    if (!response || !Array.isArray(response.games)) {
      return 'private';
    }
    return (response.games as RawOwnedGame[]).flatMap((game) => {
      const parsed = toLibraryGame(game);
      return parsed ? [parsed] : [];
    });
  }

  private key(): string | undefined {
    return this.config.get<string>('steamWebApiKey');
  }

  private async get(
    path: string,
    query: Record<string, string>,
  ): Promise<unknown> {
    const key = this.key();
    if (!key) {
      throw new SteamUnavailableError('STEAM_WEB_API_KEY is not set');
    }
    const url = new URL(path, `${API_BASE}/`);
    url.search = new URLSearchParams({ key, ...query }).toString();
    for (let attempt = 0; ; attempt += 1) {
      try {
        const response = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        if (response.ok) {
          return (await response.json()) as unknown;
        }
        if (response.status < 500 || attempt > 0) {
          throw new SteamUnavailableError(`Steam responded ${response.status}`);
        }
      } catch (error) {
        if (error instanceof SteamUnavailableError || attempt > 0) {
          throw error instanceof SteamUnavailableError
            ? error
            : new SteamUnavailableError('Steam could not be reached');
        }
      }
      await delay(RETRY_BASE_MS + Math.random() * RETRY_BASE_MS);
    }
  }
}

function toSummary(raw: RawSummary): SteamPlayerSummary | null {
  if (typeof raw.steamid !== 'string') {
    return null;
  }
  const visibility =
    raw.communityvisibilitystate === PUBLIC_VISIBILITY ? 'public' : 'private';
  const gameId = typeof raw.gameid === 'string' ? raw.gameid : null;
  return {
    steamId: raw.steamid,
    personaName: readString(raw.personaname),
    avatarUrl: readHttpsUrl(raw.avatarfull),
    profileUrl: readHttpsUrl(raw.profileurl),
    visibility,
    gameId,
    gameName: gameId ? readString(raw.gameextrainfo) : null,
  };
}

function toLibraryGame(raw: RawOwnedGame): SteamLibraryGame | null {
  if (
    typeof raw.appid !== 'number' ||
    !Number.isInteger(raw.appid) ||
    typeof raw.name !== 'string'
  ) {
    return null;
  }
  const lastPlayed =
    typeof raw.rtime_last_played === 'number' && raw.rtime_last_played > 0
      ? new Date(raw.rtime_last_played * 1000)
      : null;
  return {
    appId: raw.appid,
    name: raw.name,
    iconHash:
      typeof raw.img_icon_url === 'string' &&
      /^[0-9a-f]+$/i.test(raw.img_icon_url)
        ? raw.img_icon_url
        : null,
    playtimeMinutes: readMinutes(raw.playtime_forever),
    playtime2WeeksMinutes: readMinutes(raw.playtime_2weeks),
    lastPlayedAt: lastPlayed,
  };
}

function readObject(
  value: unknown,
  key: string,
): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const child = (value as Record<string, unknown>)[key];
  return typeof child === 'object' && child !== null
    ? (child as Record<string, unknown>)
    : null;
}

function readArray(
  value: Record<string, unknown> | null,
  key: string,
): unknown[] {
  const child = value?.[key];
  return Array.isArray(child) ? child : [];
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Only https URLs are passed on to clients, which render them as images or links. */
function readHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

function readMinutes(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
