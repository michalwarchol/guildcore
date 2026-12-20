import type { Redis } from 'ioredis';
import { RedisThrottlerStorage } from './redis-throttler.storage';

describe('RedisThrottlerStorage', () => {
  const redis = { eval: jest.fn() };
  const storage = new RedisThrottlerStorage(redis as unknown as Redis);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('counts hits under a namespaced key and reports seconds', async () => {
    redis.eval.mockResolvedValue([3, 59_001, 0, 0]);

    await expect(
      storage.increment('tracker', 60_000, 10, 60_000, 'default'),
    ).resolves.toEqual({
      totalHits: 3,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    const [, keyCount, hitsKey, blockKey, ttl, limit, blockDuration] = redis
      .eval.mock.calls[0] as unknown[];
    expect(keyCount).toBe(2);
    expect(hitsKey).toBe('rate-limit:default:tracker');
    expect(blockKey).toBe('rate-limit:default:tracker:blocked');
    expect([ttl, limit, blockDuration]).toEqual([60_000, 10, 60_000]);
  });

  it('reports a blocked key with the time left on the block', async () => {
    redis.eval.mockResolvedValue([11, 30_000, 1, 59_500]);

    await expect(
      storage.increment('tracker', 60_000, 10, 60_000, 'default'),
    ).resolves.toEqual({
      totalHits: 11,
      timeToExpire: 30,
      isBlocked: true,
      timeToBlockExpire: 60,
    });
  });
});
