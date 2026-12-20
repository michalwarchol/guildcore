import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import {
  generateOpaqueToken,
  hashSessionToken,
} from '../../auth/session-token';
import {
  SteamAuthIntent,
  SteamIntentPurpose,
} from './steam-auth-intent.entity';

export const STEAM_INTENT_TTL_MS = 10 * 60 * 1000;

export interface IntentOwner {
  userId?: string | null;
  sessionId?: string | null;
  inviteToken?: string | null;
}

/** Short-lived, one-time state for a Steam OpenID round trip. */
@Injectable()
export class SteamIntentsService {
  constructor(
    @InjectRepository(SteamAuthIntent)
    private readonly intents: Repository<SteamAuthIntent>,
  ) {}

  /** Stores a new intent and returns its raw token, for the cookie only. */
  async create(
    purpose: SteamIntentPurpose,
    owner: IntentOwner = {},
  ): Promise<string> {
    const now = new Date();
    await this.intents.delete({ expiresAt: LessThan(now) });
    const token = generateOpaqueToken();
    await this.intents.insert({
      tokenHash: hashSessionToken(token),
      purpose,
      userId: owner.userId ?? null,
      sessionId: owner.sessionId ?? null,
      inviteToken: owner.inviteToken ?? null,
      expiresAt: new Date(now.getTime() + STEAM_INTENT_TTL_MS),
      consumedAt: null,
    });
    return token;
  }

  /**
   * Marks the intent used and returns it. Null when the token is unknown,
   * expired or already used, so each callback is accepted at most once.
   */
  async consume(rawToken: string | undefined): Promise<SteamAuthIntent | null> {
    if (!rawToken) {
      return null;
    }
    const result = await this.intents
      .createQueryBuilder()
      .update(SteamAuthIntent)
      .set({ consumedAt: () => 'now()' })
      .where('token_hash = :tokenHash', {
        tokenHash: hashSessionToken(rawToken),
      })
      .andWhere('consumed_at IS NULL')
      .andWhere('expires_at > now()')
      .returning('*')
      .execute();
    const row = (result.raw as IntentRow[])[0];
    return row ? fromRow(row) : null;
  }
}

interface IntentRow {
  id: string;
  token_hash: string;
  purpose: SteamIntentPurpose;
  user_id: string | null;
  session_id: string | null;
  invite_token: string | null;
  expires_at: Date;
  consumed_at: Date | null;
  created_at: Date;
}

function fromRow(row: IntentRow): SteamAuthIntent {
  return {
    id: row.id,
    tokenHash: row.token_hash,
    purpose: row.purpose,
    userId: row.user_id,
    sessionId: row.session_id,
    inviteToken: row.invite_token,
    expiresAt: row.expires_at,
    consumedAt: row.consumed_at,
    createdAt: row.created_at,
  };
}
