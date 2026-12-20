import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../redis/redis.constants';
import { SESSION_TTL_MS } from './session-token';

/** An active session as kept in Redis. Revoked sessions are deleted. */
export interface StoredSession {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  lastSeenAt: Date;
  ip: string | null;
  userAgent: string | null;
}

/** A session together with the hash of its token, which keys it in Redis. */
export interface StoredSessionEntry {
  tokenHash: string;
  session: StoredSession;
}

interface SerializedSession {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  ip: string | null;
  userAgent: string | null;
}

export function sessionTokenKey(tokenHash: string): string {
  return `sessions:token:${tokenHash}`;
}

export function userSessionsKey(userId: string): string {
  return `sessions:user:${userId}`;
}

/**
 * Sessions in Redis. `sessions:token:{hash}` holds the session and expires
 * with it; `sessions:user:{userId}` maps session id to token hash, so a user's
 * sessions can be listed and revoked. Raw tokens are never stored.
 */
@Injectable()
export class SessionStore {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async create(tokenHash: string, session: StoredSession): Promise<void> {
    const ttl = session.expiresAt.getTime() - Date.now();
    if (ttl <= 0) {
      return;
    }
    const index = userSessionsKey(session.userId);
    await this.redis
      .multi()
      .set(sessionTokenKey(tokenHash), serialize(session), 'PX', ttl)
      .hset(index, session.id, tokenHash)
      // A new session expires last, so the index lives as long as it does.
      .pexpire(index, Math.max(ttl, SESSION_TTL_MS))
      .exec();
  }

  async findByTokenHash(tokenHash: string): Promise<StoredSession | null> {
    return deserialize(await this.redis.get(sessionTokenKey(tokenHash)));
  }

  /** Rewrites a session without changing its expiry or reviving a dead key. */
  async touch(tokenHash: string, session: StoredSession): Promise<void> {
    await this.redis.set(
      sessionTokenKey(tokenHash),
      serialize(session),
      'KEEPTTL',
      'XX',
    );
  }

  /** The token hash of one of the user's sessions, if it is still indexed. */
  async findTokenHash(
    userId: string,
    sessionId: string,
  ): Promise<string | null> {
    return this.redis.hget(userSessionsKey(userId), sessionId);
  }

  /**
   * Deletes sessions of one user and returns the ids whose session still
   * existed, so a concurrent revoke reports each session once.
   */
  async delete(
    userId: string,
    entries: readonly { sessionId: string; tokenHash: string }[],
  ): Promise<string[]> {
    if (entries.length === 0) {
      return [];
    }
    const transaction = this.redis.multi();
    for (const entry of entries) {
      transaction.del(sessionTokenKey(entry.tokenHash));
    }
    transaction.hdel(
      userSessionsKey(userId),
      ...entries.map((entry) => entry.sessionId),
    );
    const results = (await transaction.exec()) ?? [];
    return entries
      .filter((_, position) => results[position]?.[1] === 1)
      .map((entry) => entry.sessionId);
  }

  /** The user's sessions that have not expired, pruning the index of the rest. */
  async listForUser(userId: string): Promise<StoredSessionEntry[]> {
    const index = userSessionsKey(userId);
    const indexed = Object.entries(await this.redis.hgetall(index));
    if (indexed.length === 0) {
      return [];
    }
    const values = await this.redis.mget(
      indexed.map(([, tokenHash]) => sessionTokenKey(tokenHash)),
    );
    const entries: StoredSessionEntry[] = [];
    const stale: string[] = [];
    indexed.forEach(([sessionId, tokenHash], position) => {
      const session = deserialize(values[position] ?? null);
      if (session && session.id === sessionId) {
        entries.push({ tokenHash, session });
      } else {
        stale.push(sessionId);
      }
    });
    if (stale.length > 0) {
      await this.redis.hdel(index, ...stale);
    }
    return entries;
  }
}

function serialize(session: StoredSession): string {
  const value: SerializedSession = {
    id: session.id,
    userId: session.userId,
    createdAt: session.createdAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    ip: session.ip,
    userAgent: session.userAgent,
  };
  return JSON.stringify(value);
}

function deserialize(raw: string | null): StoredSession | null {
  if (raw === null) {
    return null;
  }
  let value: Partial<SerializedSession>;
  try {
    value = JSON.parse(raw) as Partial<SerializedSession>;
  } catch {
    return null;
  }
  if (
    typeof value.id !== 'string' ||
    typeof value.userId !== 'string' ||
    typeof value.createdAt !== 'string' ||
    typeof value.expiresAt !== 'string' ||
    typeof value.lastSeenAt !== 'string'
  ) {
    return null;
  }
  const session: StoredSession = {
    id: value.id,
    userId: value.userId,
    createdAt: new Date(value.createdAt),
    expiresAt: new Date(value.expiresAt),
    lastSeenAt: new Date(value.lastSeenAt),
    ip: typeof value.ip === 'string' ? value.ip : null,
    userAgent: typeof value.userAgent === 'string' ? value.userAgent : null,
  };
  if (
    Number.isNaN(session.createdAt.getTime()) ||
    Number.isNaN(session.expiresAt.getTime()) ||
    Number.isNaN(session.lastSeenAt.getTime())
  ) {
    return null;
  }
  return session;
}
