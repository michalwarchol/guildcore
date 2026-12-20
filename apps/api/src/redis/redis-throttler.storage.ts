import type { ThrottlerStorage } from '@nestjs/throttler';
import type { Redis } from 'ioredis';

/** The package does not export the record type from its entry point. */
type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;

/**
 * Counts hits in a fixed window and blocks the key once it passes the limit.
 * Returns [hits, hitsPttl, blocked (0/1), blockPttl] in milliseconds.
 */
const INCREMENT_SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local hitsTtl = redis.call('PTTL', KEYS[1])
if hitsTtl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  hitsTtl = tonumber(ARGV[1])
end
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then
  return {hits, hitsTtl, 1, blockTtl}
end
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return {hits, hitsTtl, 1, tonumber(ARGV[3])}
end
return {hits, hitsTtl, 0, 0}
`;

export const RATE_LIMIT_PREFIX = 'rate-limit:';

/** Rate-limit counters shared by every API instance and kept across restarts. */
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: Redis) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const hitsKey = `${RATE_LIMIT_PREFIX}${throttlerName}:${key}`;
    const reply = (await this.redis.eval(
      INCREMENT_SCRIPT,
      2,
      hitsKey,
      `${hitsKey}:blocked`,
      ttl,
      limit,
      Math.max(blockDuration, 1),
    )) as [number, number, number, number];
    const [totalHits, hitsTtl, blocked, blockTtl] = reply;
    return {
      totalHits,
      timeToExpire: toSeconds(hitsTtl),
      isBlocked: blocked === 1,
      timeToBlockExpire: toSeconds(blockTtl),
    };
  }
}

function toSeconds(milliseconds: number): number {
  return Math.max(0, Math.ceil(milliseconds / 1000));
}
