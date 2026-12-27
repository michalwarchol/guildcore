import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import type { AuthenticatedUser } from '../../auth/auth.service';
import type { ClientInfo } from '../../auth/session.service';
import { tokensMatch } from '../../auth/session-token';
import {
  SteamDesktopAttemptsService,
  type SteamDesktopGrant,
} from './steam-desktop-attempts.service';
import type {
  SteamDesktopCompleteRequestDto,
  SteamDesktopStartRequestDto,
} from './steam.dto';
import { type LinkOutcome, SteamLinkService } from './steam-link.service';
import type { OpenIdQuery } from './steam-openid.client';

export const STEAM_DESKTOP_CALLBACK_PATH =
  '/api/v1/integrations/steam/desktop/callback';

export type DesktopLoginResult =
  | { outcome: 'signed_in'; signedIn: AuthenticatedUser }
  | { outcome: 'not_linked' | 'failed' };

/**
 * Steam for the desktop app, which opens Steam in the system browser. That
 * browser is not signed in to Guildcore, so its answer only yields a one-time
 * code. Nothing is linked or signed in until the app that started the attempt
 * trades the code in with its secret; a Steam address sent to someone else
 * therefore gains the sender nothing.
 */
@Injectable()
export class SteamDesktopService {
  constructor(
    private readonly attempts: SteamDesktopAttemptsService,
    private readonly steam: SteamLinkService,
    private readonly config: ConfigService,
  ) {}

  /** Returns the Steam address to open; `userId` is null when signing in. */
  async start(
    userId: string | null,
    { codeChallenge, port, state }: SteamDesktopStartRequestDto,
  ): Promise<string> {
    const token = await this.attempts.createAttempt({
      userId,
      codeChallenge,
      port,
      state,
    });
    const returnTo = new URL(this.callbackUrl());
    returnTo.searchParams.set('attempt', token);
    return this.steam.authUrl(returnTo.toString());
  }

  /**
   * Handles Steam's answer. Returns where the app listens, or null for an
   * attempt that is unknown, expired or already answered.
   */
  async completeCallback(query: OpenIdQuery): Promise<string | null> {
    const token = query.attempt;
    const attempt =
      typeof token === 'string' ? await this.attempts.takeAttempt(token) : null;
    if (!attempt) {
      return null;
    }
    const result = new URL('http://127.0.0.1/steam');
    result.port = String(attempt.port);
    result.searchParams.set('state', attempt.state);
    if (query['openid.mode'] === 'cancel') {
      result.searchParams.set('outcome', 'cancelled');
      return result.toString();
    }
    // Steam signs return_to, so the answer must be for this very attempt.
    const steamId =
      attemptOf(query['openid.return_to']) === token
        ? await this.steam.verifySteamId(query, this.callbackUrl())
        : null;
    if (!steamId) {
      result.searchParams.set('outcome', 'failed');
      return result.toString();
    }
    const { userId, codeChallenge } = attempt;
    result.searchParams.set(
      'code',
      await this.attempts.createCode({ userId, codeChallenge, steamId }),
    );
    return result.toString();
  }

  async completeLogin(
    body: SteamDesktopCompleteRequestDto,
    client: ClientInfo,
  ): Promise<DesktopLoginResult> {
    const grant = await this.redeem(body);
    if (!grant || grant.userId !== null) {
      return { outcome: 'failed' };
    }
    const signedIn = await this.steam.signIn(grant.steamId, client);
    return signedIn
      ? { outcome: 'signed_in', signedIn }
      : { outcome: 'not_linked' };
  }

  async completeLink(
    userId: string,
    body: SteamDesktopCompleteRequestDto,
    ip: string | null,
  ): Promise<LinkOutcome> {
    const grant = await this.redeem(body);
    if (!grant || grant.userId !== userId) {
      return 'failed';
    }
    return this.steam.linkSteamId(userId, grant.steamId, ip);
  }

  private async redeem({
    code,
    codeVerifier,
  }: SteamDesktopCompleteRequestDto): Promise<SteamDesktopGrant | null> {
    const grant = await this.attempts.takeCode(code);
    const challenge = createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');
    return grant && tokensMatch(grant.codeChallenge, challenge) ? grant : null;
  }

  private callbackUrl(): string {
    return new URL(
      STEAM_DESKTOP_CALLBACK_PATH,
      this.config.getOrThrow<string>('apiUrl'),
    ).toString();
  }
}

function attemptOf(returnTo: unknown): string | null {
  return typeof returnTo === 'string'
    ? (URL.parse(returnTo)?.searchParams.get('attempt') ?? null)
    : null;
}
