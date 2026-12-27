import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuthService, AuthenticatedUser } from '../../auth/auth.service';
import { ClientInfo, SessionService } from '../../auth/session.service';
import { SteamIntentsService } from './steam-intents.service';
import {
  OpenIdQuery,
  SteamOpenIdClient,
  SteamOpenIdError,
} from './steam-openid.client';
import { SteamOwnedGame } from './steam-owned-game.entity';
import { SteamProfile } from './steam-profile.entity';

export const STEAM_PROVIDER = 'steam';
export const STEAM_CALLBACK_PATH = '/api/v1/integrations/steam/callback';

export type LinkOutcome = 'linked' | 'already_linked' | 'failed' | 'cancelled';
export type LoginOutcome = 'not_linked' | 'failed' | 'cancelled';

/** Where the browser goes after Steam, and the session to set, if any. */
export interface CallbackResult {
  redirectUrl: string;
  signedIn?: AuthenticatedUser;
}

/** Linking, unlinking and signing in with a Steam account. */
@Injectable()
export class SteamLinkService {
  private readonly logger = new Logger(SteamLinkService.name);

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(SteamProfile)
    private readonly profiles: Repository<SteamProfile>,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly intents: SteamIntentsService,
    private readonly openId: SteamOpenIdClient,
    private readonly config: ConfigService,
  ) {}

  /** Starts linking for the signed-in user; returns the token and Steam URL. */
  async startLink(
    userId: string,
    sessionId: string,
  ): Promise<{ token: string; redirectUrl: string }> {
    const token = await this.intents.create('link', { userId, sessionId });
    return { token, redirectUrl: this.steamUrl() };
  }

  async startLogin(
    inviteToken: string | undefined,
  ): Promise<{ token: string; redirectUrl: string }> {
    const token = await this.intents.create('login', {
      inviteToken: inviteToken ?? null,
    });
    return { token, redirectUrl: this.steamUrl() };
  }

  /**
   * Finishes a Steam round trip. Every outcome is a redirect to a fixed web
   * page; failures never say more than the outcome name.
   */
  async completeCallback(
    intentToken: string | undefined,
    sessionToken: string | undefined,
    query: OpenIdQuery,
    client: ClientInfo,
  ): Promise<CallbackResult> {
    const intent = await this.intents.consume(intentToken);
    if (!intent) {
      return { redirectUrl: this.settingsUrl('failed') };
    }
    const onFailure = (outcome: LinkOutcome & LoginOutcome): CallbackResult =>
      intent.purpose === 'link'
        ? { redirectUrl: this.settingsUrl(outcome) }
        : { redirectUrl: this.loginUrl(outcome) };

    if (query['openid.mode'] === 'cancel') {
      return onFailure('cancelled');
    }
    const steamId = await this.verifySteamId(query, this.callbackUrl());
    if (!steamId) {
      return onFailure('failed');
    }

    if (intent.purpose === 'link') {
      const resolved = await this.sessions.resolve(sessionToken, {
        rotate: false,
      });
      if (
        !resolved ||
        resolved.user.id !== intent.userId ||
        resolved.sessionId !== intent.sessionId
      ) {
        return { redirectUrl: this.settingsUrl('failed') };
      }
      const outcome = await this.linkSteamId(
        resolved.user.id,
        steamId,
        client.ip,
      );
      return { redirectUrl: this.settingsUrl(outcome) };
    }

    const signedIn = await this.signIn(steamId, client);
    if (!signedIn) {
      return { redirectUrl: this.loginUrl('not_linked') };
    }
    return { redirectUrl: this.appUrl(intent.inviteToken), signedIn };
  }

  /** The SteamID64 Steam vouches for; null when its answer is not valid. */
  async verifySteamId(
    query: OpenIdQuery,
    expectedReturnTo: string,
  ): Promise<string | null> {
    try {
      return await this.openId.verify(query, expectedReturnTo);
    } catch (error) {
      if (error instanceof SteamOpenIdError) {
        this.logger.warn(`Steam OpenID rejected: ${error.message}`);
        return null;
      }
      throw error;
    }
  }

  /** Signs in the owner of a verified Steam account; null when unlinked. */
  async signIn(
    steamId: string,
    client: ClientInfo,
  ): Promise<AuthenticatedUser | null> {
    const userId = await this.auth.findUserIdByIdentity(
      STEAM_PROVIDER,
      steamId,
    );
    return userId
      ? this.auth.signInWithIdentity(userId, 'steam_login', client)
      : null;
  }

  async updateSettings(userId: string, showOnProfile: boolean): Promise<void> {
    const result = await this.profiles.update({ userId }, { showOnProfile });
    if (!result.affected) {
      throw new NotFoundException('Steam is not linked');
    }
  }

  /** Removes the link and every cached Steam detail, after the password. */
  async unlink(
    userId: string,
    currentPassword: string,
    ip: string | null,
  ): Promise<void> {
    await this.auth.assertPassword(userId, currentPassword);
    const removed = await this.dataSource.transaction(async (manager) => {
      const had = await this.auth.deleteIdentity(
        manager,
        userId,
        STEAM_PROVIDER,
      );
      await manager.getRepository(SteamOwnedGame).delete({ userId });
      await manager.getRepository(SteamProfile).delete({ userId });
      return had;
    });
    if (!removed) {
      throw new NotFoundException('Steam is not linked');
    }
    await this.auth.recordEvent('steam_unlink', userId, ip);
  }

  callbackUrl(): string {
    return new URL(
      STEAM_CALLBACK_PATH,
      this.config.getOrThrow<string>('apiUrl'),
    ).toString();
  }

  /** Links a verified Steam account to the user. */
  async linkSteamId(
    userId: string,
    steamId: string,
    ip: string | null,
  ): Promise<LinkOutcome> {
    try {
      await this.dataSource.transaction(async (manager) => {
        await this.auth.insertIdentity(
          manager,
          userId,
          STEAM_PROVIDER,
          steamId,
        );
        await manager.getRepository(SteamProfile).insert({ userId, steamId });
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        return 'already_linked';
      }
      throw error;
    }
    await this.auth.recordEvent('steam_link', userId, ip);
    return 'linked';
  }

  /** Steam's sign-in page, which answers to `returnTo` on this API. */
  authUrl(returnTo: string): string {
    return this.openId.buildAuthUrl(returnTo, new URL(returnTo).origin);
  }

  private steamUrl(): string {
    return this.authUrl(this.callbackUrl());
  }

  private settingsUrl(outcome: LinkOutcome): string {
    const url = this.webUrl('/app/settings');
    url.searchParams.set('tab', 'account');
    url.searchParams.set('steam', outcome);
    return url.toString();
  }

  private loginUrl(outcome: LoginOutcome): string {
    const url = this.webUrl('/login');
    url.searchParams.set('steam', outcome);
    return url.toString();
  }

  private appUrl(inviteToken: string | null): string {
    const url = this.webUrl('/app');
    if (inviteToken) {
      url.searchParams.set('inviteToken', inviteToken);
    }
    return url.toString();
  }

  private webUrl(path: string): URL {
    return new URL(path, this.config.getOrThrow<string>('webUrl'));
  }
}
