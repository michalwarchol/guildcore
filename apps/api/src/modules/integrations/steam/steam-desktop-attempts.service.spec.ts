import type { Redis } from 'ioredis';
import {
  STEAM_ATTEMPT_TTL_MS,
  STEAM_CODE_TTL_MS,
  SteamDesktopAttemptsService,
} from './steam-desktop-attempts.service';

describe('SteamDesktopAttemptsService', () => {
  const redis = { set: jest.fn(), getdel: jest.fn() };
  const service = new SteamDesktopAttemptsService(redis as unknown as Redis);

  beforeEach(() => jest.clearAllMocks());

  it('keeps attempts and codes for a short time, without the raw token', async () => {
    const attempt = await service.createAttempt({
      userId: null,
      codeChallenge: 'challenge',
      port: 50000,
      state: 'state',
    });
    const code = await service.createCode({
      userId: null,
      codeChallenge: 'challenge',
      steamId: '76561198000000001',
    });

    const [first, second] = redis.set.mock.calls as unknown[][];
    expect(first.slice(2)).toEqual(['PX', STEAM_ATTEMPT_TTL_MS]);
    expect(second.slice(2)).toEqual(['PX', STEAM_CODE_TTL_MS]);
    expect(JSON.stringify(first)).not.toContain(attempt);
    expect(JSON.stringify(second)).not.toContain(code);
  });

  it('returns null for a token that is unknown, expired or already used', async () => {
    redis.getdel.mockResolvedValue(null);

    await expect(service.takeAttempt('token')).resolves.toBeNull();
    await expect(service.takeCode('token')).resolves.toBeNull();
  });
});
