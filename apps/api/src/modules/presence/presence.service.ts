import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../redis/redis.constants';

export const PRESENCE_HEARTBEAT_MS = 30_000;
export const PRESENCE_STALE_MS = 90_000;
export const PRESENCE_ONLINE_KEY = 'presence:online';

export type PresenceStatus = 'online' | 'offline';

export type PresenceListener = (userId: string, status: PresenceStatus) => void;

export function presenceUserKey(userId: string): string {
  return `presence:user:${userId}`;
}

/**
 * Prunes stale sockets, adds this one and reports whether the user had none
 * left before it. KEYS: user set, online set. ARGV: socket id, now, cutoff,
 * user id.
 */
const CONNECT_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', '(' .. ARGV[3])
local before = redis.call('ZCARD', KEYS[1])
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1])
redis.call('SADD', KEYS[2], ARGV[4])
if before == 0 then
  return 1
end
return 0
`;

/**
 * Removes the socket and reports whether it was the user's last one.
 * KEYS: user set, online set. ARGV: socket id, cutoff, user id.
 */
const DISCONNECT_SCRIPT = `
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', '(' .. ARGV[2])
if redis.call('ZCARD', KEYS[1]) > 0 then
  return 0
end
redis.call('DEL', KEYS[1])
redis.call('SREM', KEYS[2], ARGV[3])
return removed
`;

/**
 * Drops sockets not seen since the cutoff and reports whether none are left.
 * KEYS: user set, online set. ARGV: cutoff, user id.
 */
const SWEEP_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', '(' .. ARGV[1])
if redis.call('ZCARD', KEYS[1]) > 0 then
  return 0
end
redis.call('DEL', KEYS[1])
redis.call('SREM', KEYS[2], ARGV[2])
return 1
`;

/**
 * Who has at least one open Socket.IO connection, kept in Redis so every API
 * instance sees it. Each instance refreshes its own sockets every 30 s; a
 * socket not refreshed for 90 s (its instance crashed) no longer counts.
 */
@Injectable()
export class PresenceService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PresenceService.name);
  private readonly sockets = new Map<string, string>();
  private readonly listeners: PresenceListener[] = [];
  private timer: NodeJS.Timeout | null = null;

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick().catch(() => {
        this.logger.error('Presence heartbeat failed');
      });
    }, PRESENCE_HEARTBEAT_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Called for changes found by the heartbeat and sweep, not by connect/disconnect. */
  onChange(listener: PresenceListener): void {
    this.listeners.push(listener);
  }

  /** Returns true when this is the user's first live socket. */
  async connect(socketId: string, userId: string): Promise<boolean> {
    this.sockets.set(socketId, userId);
    return this.touch(socketId, userId);
  }

  /** Returns true when the user has no live socket left. */
  async disconnect(socketId: string, userId: string): Promise<boolean> {
    this.sockets.delete(socketId);
    const reply = await this.redis.eval(
      DISCONNECT_SCRIPT,
      2,
      presenceUserKey(userId),
      PRESENCE_ONLINE_KEY,
      socketId,
      Date.now() - PRESENCE_STALE_MS,
      userId,
    );
    return Number(reply) === 1;
  }

  async onlineAmong(userIds: readonly string[]): Promise<Set<string>> {
    if (userIds.length === 0) {
      return new Set();
    }
    const cutoff = Date.now() - PRESENCE_STALE_MS;
    const pipeline = this.redis.pipeline();
    for (const userId of userIds) {
      pipeline.zcount(presenceUserKey(userId), cutoff, '+inf');
    }
    const replies = (await pipeline.exec()) ?? [];
    const online = new Set<string>();
    replies.forEach(([error, count], index) => {
      if (!error && Number(count) > 0) {
        online.add(userIds[index]);
      }
    });
    return online;
  }

  /** Refreshes this instance's sockets, then expires everyone not refreshed. */
  async tick(): Promise<void> {
    for (const [socketId, userId] of this.sockets) {
      if (await this.touch(socketId, userId)) {
        this.notify(userId, 'online');
      }
    }
    await this.sweep();
  }

  async sweep(): Promise<void> {
    const cutoff = Date.now() - PRESENCE_STALE_MS;
    let cursor = '0';
    do {
      const [next, userIds] = await this.redis.sscan(
        PRESENCE_ONLINE_KEY,
        cursor,
        'COUNT',
        500,
      );
      cursor = next;
      for (const userId of userIds) {
        const reply = await this.redis.eval(
          SWEEP_SCRIPT,
          2,
          presenceUserKey(userId),
          PRESENCE_ONLINE_KEY,
          cutoff,
          userId,
        );
        if (Number(reply) === 1) {
          this.notify(userId, 'offline');
        }
      }
    } while (cursor !== '0');
  }

  private async touch(socketId: string, userId: string): Promise<boolean> {
    const now = Date.now();
    const reply = await this.redis.eval(
      CONNECT_SCRIPT,
      2,
      presenceUserKey(userId),
      PRESENCE_ONLINE_KEY,
      socketId,
      now,
      now - PRESENCE_STALE_MS,
      userId,
    );
    return Number(reply) === 1;
  }

  private notify(userId: string, status: PresenceStatus): void {
    for (const listener of this.listeners) {
      listener(userId, status);
    }
  }
}
