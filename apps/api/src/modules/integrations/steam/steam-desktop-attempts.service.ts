import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../../redis/redis.constants';
import {
  generateOpaqueToken,
  hashSessionToken,
} from '../../auth/session-token';

export const STEAM_ATTEMPT_TTL_MS = 10 * 60 * 1000;
export const STEAM_CODE_TTL_MS = 60 * 1000;

/** A Steam round trip the desktop app started in the system browser. */
export interface SteamDesktopAttempt {
  /** Who is linking; null when signing in. */
  userId: string | null;
  /** Hash of the secret only the app that started this holds. */
  codeChallenge: string;
  /** Where that app listens on its own machine. */
  port: number;
  /** Lets the app recognise the answer to its own request. */
  state: string;
}

/** An attempt whose Steam account has been verified. */
export interface SteamDesktopGrant {
  userId: string | null;
  codeChallenge: string;
  steamId: string;
}

/**
 * One-time state in Redis: an attempt until Steam answers, then a code until
 * the app collects the result. Taking either removes it. Only hashes of the
 * tokens are stored.
 */
@Injectable()
export class SteamDesktopAttemptsService {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  createAttempt(attempt: SteamDesktopAttempt): Promise<string> {
    return this.put('attempt', attempt, STEAM_ATTEMPT_TTL_MS);
  }

  takeAttempt(token: string): Promise<SteamDesktopAttempt | null> {
    return this.take<SteamDesktopAttempt>('attempt', token);
  }

  createCode(grant: SteamDesktopGrant): Promise<string> {
    return this.put('code', grant, STEAM_CODE_TTL_MS);
  }

  takeCode(code: string): Promise<SteamDesktopGrant | null> {
    return this.take<SteamDesktopGrant>('code', code);
  }

  private async put(
    kind: string,
    value: object,
    ttlMs: number,
  ): Promise<string> {
    const token = generateOpaqueToken();
    await this.redis.set(key(kind, token), JSON.stringify(value), 'PX', ttlMs);
    return token;
  }

  private async take<T>(kind: string, token: string): Promise<T | null> {
    const stored = await this.redis.getdel(key(kind, token));
    return stored === null ? null : (JSON.parse(stored) as T);
  }
}

function key(kind: string, token: string): string {
  return `steam-desktop:${kind}:${hashSessionToken(token)}`;
}
