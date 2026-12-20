import { ConfigService } from '@nestjs/config';
import { SteamApiClient, SteamUnavailableError } from './steam-api.client';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('SteamApiClient', () => {
  const fetchMock = jest.fn();
  let key: string | undefined;
  const config = { get: jest.fn(() => key) };
  const client = new SteamApiClient(config as unknown as ConfigService);

  beforeEach(() => {
    key = 'test-key';
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('asks for at most 100 players per call and keeps SteamIDs as strings', async () => {
    const ids = Array.from(
      { length: 150 },
      (_, index) => `7656119800000${String(index).padStart(4, '0')}`,
    );
    fetchMock.mockImplementation((url: URL) => {
      const requested = url.searchParams.get('steamids')?.split(',') ?? [];
      return Promise.resolve(
        json({
          response: {
            players: requested.map((steamid) => ({
              steamid,
              personaname: 'Rowan',
              communityvisibilitystate: 3,
              profileurl: 'https://steamcommunity.com/id/rowan/',
              avatarfull: 'https://avatars.steamstatic.com/a_full.jpg',
              gameid: '730',
              gameextrainfo: 'Counter-Strike 2',
            })),
          },
        }),
      );
    });

    const summaries = await client.getPlayerSummaries(ids);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(summaries).toHaveLength(150);
    expect(summaries[0]).toEqual({
      steamId: ids[0],
      personaName: 'Rowan',
      avatarUrl: 'https://avatars.steamstatic.com/a_full.jpg',
      profileUrl: 'https://steamcommunity.com/id/rowan/',
      visibility: 'public',
      gameId: '730',
      gameName: 'Counter-Strike 2',
    });
  });

  it('treats any visibility other than public as private and drops non-https URLs', async () => {
    fetchMock.mockResolvedValue(
      json({
        response: {
          players: [
            {
              steamid: '76561198000000001',
              personaname: 'Hidden',
              communityvisibilitystate: 1,
              profileurl: 'javascript:alert(1)',
            },
          ],
        },
      }),
    );

    const [summary] = await client.getPlayerSummaries(['76561198000000001']);

    expect(summary.visibility).toBe('private');
    expect(summary.profileUrl).toBeNull();
    expect(summary.gameId).toBeNull();
  });

  it('reports a library without game details as private', async () => {
    fetchMock.mockResolvedValue(json({ response: {} }));

    await expect(client.getOwnedGames('76561198000000001')).resolves.toBe(
      'private',
    );
  });

  it('reads library games, playtime and last played time', async () => {
    fetchMock.mockResolvedValue(
      json({
        response: {
          game_count: 1,
          games: [
            {
              appid: 570,
              name: 'Dota 2',
              img_icon_url: '0bbb630d63262dd66d2fdd0f7d37e8661a410075',
              playtime_forever: 1200,
              playtime_2weeks: 90,
              rtime_last_played: 1_766_000_000,
            },
            { appid: 'bad' },
          ],
        },
      }),
    );

    const games = await client.getOwnedGames('76561198000000001');

    expect(games).toEqual([
      {
        appId: 570,
        name: 'Dota 2',
        iconHash: '0bbb630d63262dd66d2fdd0f7d37e8661a410075',
        playtimeMinutes: 1200,
        playtime2WeeksMinutes: 90,
        lastPlayedAt: new Date(1_766_000_000 * 1000),
      },
    ]);
  });

  it('retries a server error once, then gives up', async () => {
    fetchMock.mockResolvedValue(json({}, 503));

    await expect(
      client.getPlayerSummaries(['76561198000000001']),
    ).rejects.toBeInstanceOf(SteamUnavailableError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry a client error', async () => {
    fetchMock.mockResolvedValue(json({}, 403));

    await expect(
      client.getOwnedGames('76561198000000001'),
    ).rejects.toBeInstanceOf(SteamUnavailableError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('makes no call without an API key', async () => {
    key = undefined;

    expect(client.available).toBe(false);
    await expect(
      client.getPlayerSummaries(['76561198000000001']),
    ).rejects.toBeInstanceOf(SteamUnavailableError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
