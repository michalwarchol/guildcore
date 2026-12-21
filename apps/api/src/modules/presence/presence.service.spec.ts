import type { Redis } from 'ioredis';
import {
  PRESENCE_ONLINE_KEY,
  PRESENCE_STALE_MS,
  PresenceService,
} from './presence.service';

describe('PresenceService', () => {
  const zcount = jest.fn();
  const exec = jest.fn();
  const redis = {
    eval: jest.fn(),
    sscan: jest.fn(),
    pipeline: jest.fn(() => ({ zcount, exec })),
  };
  let service: PresenceService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: 1_000_000 });
    service = new PresenceService(redis as unknown as Redis);
  });

  afterEach(() => {
    service.onModuleDestroy();
    jest.useRealTimers();
  });

  it('reports the first socket of a user as coming online', async () => {
    redis.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await expect(service.connect('socket-1', 'user-1')).resolves.toBe(true);
    await expect(service.connect('socket-2', 'user-1')).resolves.toBe(false);

    const [, keyCount, userKey, onlineKey, socketId, now, cutoff, userId] =
      redis.eval.mock.calls[0] as unknown[];
    expect(keyCount).toBe(2);
    expect(userKey).toBe('presence:user:user-1');
    expect(onlineKey).toBe(PRESENCE_ONLINE_KEY);
    expect([socketId, now, cutoff, userId]).toEqual([
      'socket-1',
      1_000_000,
      1_000_000 - PRESENCE_STALE_MS,
      'user-1',
    ]);
  });

  it('reports going offline only for the last socket', async () => {
    redis.eval.mockResolvedValueOnce(0).mockResolvedValueOnce(1);

    await expect(service.disconnect('socket-1', 'user-1')).resolves.toBe(false);
    await expect(service.disconnect('socket-2', 'user-1')).resolves.toBe(true);
  });

  it('counts only sockets seen within the stale limit', async () => {
    exec.mockResolvedValue([
      [null, 2],
      [null, 0],
      [new Error('down'), 3],
    ]);

    const online = await service.onlineAmong(['a', 'b', 'c']);

    expect([...online]).toEqual(['a']);
    expect(zcount).toHaveBeenCalledWith(
      'presence:user:a',
      1_000_000 - PRESENCE_STALE_MS,
      '+inf',
    );
  });

  it('asks Redis nothing for an empty list', async () => {
    await expect(service.onlineAmong([])).resolves.toEqual(new Set());
    expect(redis.pipeline).not.toHaveBeenCalled();
  });

  it('refreshes local sockets and reports users the sweep expired', async () => {
    const listener = jest.fn();
    service.onChange(listener);
    redis.eval.mockResolvedValueOnce(1);
    await service.connect('socket-1', 'user-1');
    redis.eval.mockReset();
    redis.eval
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(1);
    redis.sscan.mockResolvedValue(['0', ['user-1', 'user-2']]);

    await service.tick();

    expect(listener.mock.calls).toEqual([
      ['user-1', 'online'],
      ['user-2', 'offline'],
    ]);
    expect(redis.sscan).toHaveBeenCalledWith(
      PRESENCE_ONLINE_KEY,
      '0',
      'COUNT',
      500,
    );
  });

  it('stops refreshing a socket once it disconnects', async () => {
    redis.eval.mockResolvedValue(0);
    redis.sscan.mockResolvedValue(['0', []]);
    await service.connect('socket-1', 'user-1');
    await service.disconnect('socket-1', 'user-1');
    redis.eval.mockClear();

    await service.tick();

    expect(redis.eval).not.toHaveBeenCalled();
  });
});
