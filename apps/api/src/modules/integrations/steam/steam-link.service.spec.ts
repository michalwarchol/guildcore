import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { AuthService } from '../../auth/auth.service';
import { SessionService } from '../../auth/session.service';
import type { SteamAuthIntent } from './steam-auth-intent.entity';
import { SteamIntentsService } from './steam-intents.service';
import { SteamLinkService } from './steam-link.service';
import { SteamOpenIdClient, SteamOpenIdError } from './steam-openid.client';
import { SteamProfile } from './steam-profile.entity';

const STEAM_ID = '76561198000000001';
const CLIENT = { ip: '203.0.113.7', userAgent: 'jest' };

function intent(overrides: Partial<SteamAuthIntent> = {}): SteamAuthIntent {
  return {
    id: 'intent-1',
    tokenHash: 'hash',
    purpose: 'link',
    userId: 'user-1',
    sessionId: 'session-1',
    inviteToken: null,
    expiresAt: new Date(Date.now() + 60_000),
    consumedAt: new Date(),
    createdAt: new Date(),
    ...overrides,
  };
}

describe('SteamLinkService', () => {
  const repositories = {
    insert: jest.fn(),
    delete: jest.fn(),
  };
  const manager = {
    getRepository: jest.fn(() => repositories),
  } as unknown as EntityManager;
  const dataSource = {
    transaction: jest.fn(
      async (work: (value: EntityManager) => Promise<unknown>) => work(manager),
    ),
  };
  const profiles = { update: jest.fn() };
  const auth = {
    insertIdentity: jest.fn(),
    deleteIdentity: jest.fn(),
    findUserIdByIdentity: jest.fn(),
    signInWithIdentity: jest.fn(),
    assertPassword: jest.fn(),
    recordEvent: jest.fn(),
  };
  const sessions = { resolve: jest.fn() };
  const intents = { create: jest.fn(), consume: jest.fn() };
  const openId = {
    buildAuthUrl: jest.fn(() => 'https://steamcommunity.com/openid/login?x'),
    verify: jest.fn(),
  };
  const config = {
    getOrThrow: jest.fn((key: string) =>
      key === 'apiUrl' ? 'http://localhost:3000' : 'http://localhost:5173',
    ),
  };
  const service = new SteamLinkService(
    dataSource as unknown as DataSource,
    profiles as unknown as Repository<SteamProfile>,
    auth as unknown as AuthService,
    sessions as unknown as SessionService,
    intents as unknown as SteamIntentsService,
    openId as unknown as SteamOpenIdClient,
    config as unknown as ConfigService,
  );

  function complete(query: Record<string, string> = {}) {
    return service.completeCallback(
      'intent-token',
      'session-token',
      query,
      CLIENT,
    );
  }

  beforeEach(() => {
    jest.clearAllMocks();
    intents.consume.mockResolvedValue(intent());
    openId.verify.mockResolvedValue(STEAM_ID);
    sessions.resolve.mockResolvedValue({
      user: { id: 'user-1' },
      sessionId: 'session-1',
    });
  });

  it('sends Steam back to the fixed callback URL, with the API origin as realm', async () => {
    intents.create.mockResolvedValue('raw-token');

    const started = await service.startLink('user-1', 'session-1');

    expect(started.token).toBe('raw-token');
    expect(intents.create).toHaveBeenCalledWith('link', {
      userId: 'user-1',
      sessionId: 'session-1',
    });
    expect(openId.buildAuthUrl).toHaveBeenCalledWith(
      'http://localhost:3000/api/v1/integrations/steam/callback',
      'http://localhost:3000',
    );
  });

  it('links the verified SteamID to the user who started linking', async () => {
    const result = await complete();

    expect(auth.insertIdentity).toHaveBeenCalledWith(
      manager,
      'user-1',
      'steam',
      STEAM_ID,
    );
    expect(repositories.insert).toHaveBeenCalledWith({
      userId: 'user-1',
      steamId: STEAM_ID,
    });
    expect(auth.recordEvent).toHaveBeenCalledWith(
      'steam_link',
      'user-1',
      CLIENT.ip,
    );
    expect(result.redirectUrl).toBe(
      'http://localhost:5173/app/settings?tab=account&steam=linked',
    );
  });

  it('fails without verifying when the intent is missing, expired or used', async () => {
    intents.consume.mockResolvedValue(null);

    const result = await complete();

    expect(openId.verify).not.toHaveBeenCalled();
    expect(result.redirectUrl).toContain('steam=failed');
  });

  it('reports a cancelled sign-in', async () => {
    const result = await complete({ 'openid.mode': 'cancel' });

    expect(openId.verify).not.toHaveBeenCalled();
    expect(result.redirectUrl).toContain('steam=cancelled');
  });

  it('fails when Steam does not vouch for the response', async () => {
    openId.verify.mockRejectedValue(new SteamOpenIdError('nope'));

    const result = await complete();

    expect(auth.insertIdentity).not.toHaveBeenCalled();
    expect(result.redirectUrl).toContain('steam=failed');
  });

  it.each([
    ['no session', null],
    ['another user', { user: { id: 'user-2' }, sessionId: 'session-1' }],
    ['another session', { user: { id: 'user-1' }, sessionId: 'session-2' }],
  ])('does not link with %s', async (_label, resolved) => {
    sessions.resolve.mockResolvedValue(resolved);

    const result = await complete();

    expect(auth.insertIdentity).not.toHaveBeenCalled();
    expect(result.redirectUrl).toContain('steam=failed');
  });

  it('reports a SteamID or user that is already linked', async () => {
    auth.insertIdentity.mockRejectedValue(new ConflictException());

    const result = await complete();

    expect(auth.recordEvent).not.toHaveBeenCalled();
    expect(result.redirectUrl).toContain('steam=already_linked');
  });

  it('signs in the user a SteamID is linked to and keeps the invitation', async () => {
    intents.consume.mockResolvedValue(
      intent({
        purpose: 'login',
        userId: null,
        sessionId: null,
        inviteToken: 'invite_123',
      }),
    );
    auth.findUserIdByIdentity.mockResolvedValue('user-9');
    const signedIn = { profile: { id: 'user-9' }, session: { token: 't' } };
    auth.signInWithIdentity.mockResolvedValue(signedIn);

    const result = await complete();

    expect(auth.findUserIdByIdentity).toHaveBeenCalledWith('steam', STEAM_ID);
    expect(auth.signInWithIdentity).toHaveBeenCalledWith(
      'user-9',
      'steam_login',
      CLIENT,
    );
    expect(result.signedIn).toBe(signedIn);
    expect(result.redirectUrl).toBe(
      'http://localhost:5173/app?inviteToken=invite_123',
    );
    expect(sessions.resolve).not.toHaveBeenCalled();
  });

  it('sends an unlinked SteamID back to the login page', async () => {
    intents.consume.mockResolvedValue(
      intent({ purpose: 'login', userId: null, sessionId: null }),
    );
    auth.findUserIdByIdentity.mockResolvedValue(null);

    const result = await complete();

    expect(auth.signInWithIdentity).not.toHaveBeenCalled();
    expect(result.signedIn).toBeUndefined();
    expect(result.redirectUrl).toBe(
      'http://localhost:5173/login?steam=not_linked',
    );
  });

  it('keeps the link when the password is wrong', async () => {
    auth.assertPassword.mockRejectedValue(
      new BadRequestException(['currentPassword is incorrect']),
    );

    await expect(
      service.unlink('user-1', 'wrong', null),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('removes the link and cached data, and records it', async () => {
    auth.assertPassword.mockResolvedValue({});
    auth.deleteIdentity.mockResolvedValue(true);

    await service.unlink('user-1', 'password123', CLIENT.ip);

    expect(auth.deleteIdentity).toHaveBeenCalledWith(
      manager,
      'user-1',
      'steam',
    );
    expect(repositories.delete).toHaveBeenCalledTimes(2);
    expect(auth.recordEvent).toHaveBeenCalledWith(
      'steam_unlink',
      'user-1',
      CLIENT.ip,
    );
  });

  it('reports unlinking when nothing is linked as not found', async () => {
    auth.assertPassword.mockResolvedValue({});
    auth.deleteIdentity.mockResolvedValue(false);

    await expect(
      service.unlink('user-1', 'password123', null),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(auth.recordEvent).not.toHaveBeenCalled();
  });
});
