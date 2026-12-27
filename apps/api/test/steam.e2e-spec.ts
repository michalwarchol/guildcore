import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { AuthIdentity } from '../src/modules/auth/auth-identity.entity';
import { CSRF_COOKIE, SESSION_COOKIE } from '../src/modules/auth/session-token';
import {
  DESKTOP_ORIGIN,
  SESSION_HEADER,
} from '../src/modules/auth/session-transport';
import {
  SteamApiClient,
  SteamLibraryGame,
  SteamPlayerSummary,
} from '../src/modules/integrations/steam/steam-api.client';
import { STEAM_INTENT_COOKIE } from '../src/modules/integrations/steam/steam-intent-cookie';
import {
  OpenIdQuery,
  SteamOpenIdClient,
  SteamOpenIdError,
} from '../src/modules/integrations/steam/steam-openid.client';
import { SteamOwnedGame } from '../src/modules/integrations/steam/steam-owned-game.entity';
import { SteamProfile } from '../src/modules/integrations/steam/steam-profile.entity';
import { User } from '../src/modules/users/user.entity';

const EMAIL_DOMAIN = '@e2e-steam.michalwarchol.com';
const STEAM_LOGIN = 'https://steamcommunity.com/openid/login';

type Account = {
  id: string;
  email: string;
  cookies: string;
  csrf: string;
};

/** Accepts any id_res response for a Steam claimed id, as Steam would. */
class FakeOpenIdClient {
  buildAuthUrl(returnTo: string): string {
    return `${STEAM_LOGIN}?openid.return_to=${encodeURIComponent(returnTo)}`;
  }

  verify(query: OpenIdQuery): Promise<string> {
    const claimed = query['openid.claimed_id'];
    const steamId =
      typeof claimed === 'string'
        ? /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(
            claimed,
          )?.[1]
        : undefined;
    if (query['openid.mode'] !== 'id_res' || !steamId) {
      return Promise.reject(new SteamOpenIdError('invalid'));
    }
    return Promise.resolve(steamId);
  }
}

class FakeSteamApi {
  readonly available = true;
  readonly summaries = new Map<string, SteamPlayerSummary>();
  readonly libraries = new Map<string, SteamLibraryGame[] | 'private'>();

  getPlayerSummaries(ids: readonly string[]): Promise<SteamPlayerSummary[]> {
    return Promise.resolve(
      ids.flatMap((id) => {
        const summary = this.summaries.get(id);
        return summary ? [summary] : [];
      }),
    );
  }

  getOwnedGames(steamId: string): Promise<SteamLibraryGame[] | 'private'> {
    return Promise.resolve(this.libraries.get(steamId) ?? 'private');
  }
}

function game(appId: number, name: string, minutes: number): SteamLibraryGame {
  return {
    appId,
    name,
    iconHash: 'abc123',
    playtimeMinutes: minutes,
    playtime2WeeksMinutes: minutes > 100 ? 30 : 0,
    lastPlayedAt: null,
  };
}

let steamIdCounter = 0;

/** A SteamID64 above 2^53, which a JavaScript number would round. */
function uniqueSteamId(): string {
  steamIdCounter += 1;
  const suffix = `${Date.now() % 1_000_000}${String(steamIdCounter).padStart(3, '0')}`;
  return `7656119${suffix.padStart(10, '0').slice(-10)}`;
}

describe('Steam integration (e2e)', () => {
  let app: INestApplication<App>;
  let origin: string;
  let server: ReturnType<INestApplication['getHttpServer']>;
  const steam = new FakeSteamApi();

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(SteamOpenIdClient)
      .useValue(new FakeOpenIdClient())
      .overrideProvider(SteamApiClient)
      .useValue(steam)
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    origin = new URL(app.get(ConfigService).getOrThrow<string>('webUrl'))
      .origin;
    await app.listen(0);
    server = app.getHttpServer();
  });

  afterAll(async () => {
    const users = app.get(DataSource).getRepository(User);
    await users.delete({ email: Like(`%${EMAIL_DOMAIN}`) });
    await app.close();
  });

  async function register(label: string): Promise<Account> {
    const email = `${label}-${Date.now()}-${Math.random().toString(16).slice(2)}${EMAIL_DOMAIN}`;
    const username = `${label.replace(/-/g, '_')}_${Math.random().toString(16).slice(2, 10)}`;
    const response = await request(server)
      .post('/api/v1/auth/register')
      .set('Origin', origin)
      .send({ email, username, password: 'password123' })
      .expect(201);
    return {
      id: response.body.id as string,
      email,
      ...signedFrom(response.headers['set-cookie']),
    };
  }

  function mutate(
    account: Account,
    method: 'post' | 'patch' | 'delete',
    path: string,
  ): request.Test {
    return request(server)
      [method](`/api/v1/${path}`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf);
  }

  async function startLink(account: Account): Promise<string> {
    const response = await mutate(
      account,
      'post',
      'integrations/steam/link',
    ).expect(200);
    expect(response.body.redirectUrl).toContain(STEAM_LOGIN);
    return intentCookie(response.headers['set-cookie']);
  }

  function callback(cookies: string, steamId: string, mode = 'id_res') {
    const claimed = `https://steamcommunity.com/openid/id/${steamId}`;
    return request(server)
      .get('/api/v1/integrations/steam/callback')
      .query({
        'openid.mode': mode,
        'openid.claimed_id': claimed,
        'openid.identity': claimed,
      })
      .set('Cookie', cookies)
      .expect(302);
  }

  async function link(account: Account, steamId: string): Promise<string> {
    const intent = await startLink(account);
    const response = await callback(`${account.cookies}; ${intent}`, steamId);
    return response.headers.location as string;
  }

  async function createGuild(owner: Account): Promise<string> {
    const response = await mutate(owner, 'post', 'guilds')
      .send({ name: 'Steam Squad' })
      .expect(201);
    return response.body.id as string;
  }

  async function join(owner: Account, member: Account, guildId: string) {
    const invitation = await mutate(
      owner,
      'post',
      `guilds/${guildId}/invitations`,
    ).expect(201);
    await mutate(
      member,
      'post',
      `invitations/${invitation.body.token}/accept`,
    ).expect(200);
  }

  it('links a Steam account to the user who started linking', async () => {
    const account = await register('linker');
    const steamId = uniqueSteamId();
    steam.summaries.set(steamId, {
      steamId,
      personaName: 'Linker',
      avatarUrl: 'https://avatars.steamstatic.com/linker_full.jpg',
      profileUrl: `https://steamcommunity.com/profiles/${steamId}/`,
      visibility: 'public',
      gameId: null,
      gameName: null,
    });

    const location = await link(account, steamId);

    expect(location).toBe(`${origin}/app/settings?tab=account&steam=linked`);
    const integration = await request(server)
      .get('/api/v1/integrations/steam')
      .set('Cookie', account.cookies)
      .expect(200);
    expect(integration.body).toMatchObject({
      linked: true,
      steamId,
      personaName: 'Linker',
      visibility: 'public',
      showOnProfile: true,
    });
    const activity = await request(server)
      .get('/api/v1/auth/activity')
      .set('Cookie', account.cookies)
      .expect(200);
    expect(activity.body[0].action).toBe('steam_link');
  });

  it('accepts each linking round trip once', async () => {
    const account = await register('replay');
    const intent = await startLink(account);
    const cookies = `${account.cookies}; ${intent}`;

    await callback(cookies, uniqueSteamId(), 'cancel').expect(
      'Location',
      `${origin}/app/settings?tab=account&steam=cancelled`,
    );
    await callback(cookies, uniqueSteamId()).expect(
      'Location',
      `${origin}/app/settings?tab=account&steam=failed`,
    );
    await callback(account.cookies, uniqueSteamId()).expect(
      'Location',
      `${origin}/app/settings?tab=account&steam=failed`,
    );
    await request(server)
      .get('/api/v1/integrations/steam')
      .set('Cookie', account.cookies)
      .expect(200, { linked: false });
  });

  it('does not link with a round trip started by someone else', async () => {
    const attacker = await register('attacker');
    const victim = await register('victim');
    const intent = await startLink(attacker);

    await callback(`${victim.cookies}; ${intent}`, uniqueSteamId()).expect(
      'Location',
      `${origin}/app/settings?tab=account&steam=failed`,
    );

    for (const account of [attacker, victim]) {
      await request(server)
        .get('/api/v1/integrations/steam')
        .set('Cookie', account.cookies)
        .expect(200, { linked: false });
    }
  });

  it('refuses a SteamID that is already linked, and a second Steam account', async () => {
    const first = await register('first');
    const second = await register('second');
    const steamId = uniqueSteamId();
    await link(first, steamId);

    expect(await link(second, steamId)).toContain('steam=already_linked');
    expect(await link(first, uniqueSteamId())).toContain(
      'steam=already_linked',
    );
    const identities = await app
      .get(DataSource)
      .getRepository(AuthIdentity)
      .find({ where: { providerUserId: steamId } });
    expect(identities).toHaveLength(1);
    expect(identities[0].userId).toBe(first.id);
  });

  it('signs in with a linked Steam account and keeps an invitation', async () => {
    const account = await register('steam-login');
    const steamId = uniqueSteamId();
    await link(account, steamId);

    const started = await request(server)
      .post('/api/v1/auth/steam/login')
      .set('Origin', origin)
      .send({ inviteToken: 'abc_123' })
      .expect(200);
    const response = await callback(
      intentCookie(started.headers['set-cookie']),
      steamId,
    );

    expect(response.headers.location).toBe(`${origin}/app?inviteToken=abc_123`);
    const session = signedFrom(response.headers['set-cookie']);
    const me = await request(server)
      .get('/api/v1/users/me')
      .set('Cookie', session.cookies)
      .expect(200);
    expect(me.body.id).toBe(account.id);
  });

  it('sends an unlinked Steam account back to the login page', async () => {
    const started = await request(server)
      .post('/api/v1/auth/steam/login')
      .set('Origin', origin)
      .send({})
      .expect(200);

    const response = await callback(
      intentCookie(started.headers['set-cookie']),
      uniqueSteamId(),
    );

    expect(response.headers.location).toBe(`${origin}/login?steam=not_linked`);
    expect(String(response.headers['set-cookie'])).not.toContain(
      `${SESSION_COOKIE}=`,
    );
  });

  it('rejects a Steam sign-in started from another origin', async () => {
    await request(server)
      .post('/api/v1/auth/steam/login')
      .set('Origin', 'https://evil.test')
      .send({})
      .expect(403);
  });

  it('shows what guild members play, and their games, only to members', async () => {
    const owner = await register('host');
    const member = await register('player');
    const outsider = await register('outsider');
    const guildId = await createGuild(owner);
    await join(owner, member, guildId);
    const ownerSteam = uniqueSteamId();
    const memberSteam = uniqueSteamId();
    steam.summaries.set(memberSteam, {
      steamId: memberSteam,
      personaName: 'Player',
      avatarUrl: null,
      profileUrl: null,
      visibility: 'public',
      gameId: '730',
      gameName: 'Counter-Strike 2',
    });
    steam.libraries.set(memberSteam, [
      game(730, 'Counter-Strike 2', 600),
      game(570, 'Dota 2', 50),
      game(440, 'Team Fortress 2', 300),
    ]);
    steam.libraries.set(ownerSteam, [
      game(570, 'Dota 2', 900),
      game(440, 'Team Fortress 2', 10),
    ]);
    await link(owner, ownerSteam);
    await link(member, memberSteam);

    const activity = await request(server)
      .get(`/api/v1/guilds/${guildId}/steam-activity`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(activity.body.members).toContainEqual({
      userId: member.id,
      personaName: 'Player',
      profileUrl: null,
      playing: { gameId: '730', name: 'Counter-Strike 2' },
    });
    await request(server)
      .get(`/api/v1/guilds/${guildId}/steam-activity`)
      .set('Cookie', outsider.cookies)
      .expect(404);

    const profile = await request(server)
      .get(`/api/v1/users/${member.id}/steam`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(profile.body.games.status).toBe('visible');
    expect(profile.body.games.viewerLibrary).toBe('visible');
    expect(
      profile.body.games.recent.map((g: { name: string }) => g.name),
    ).toEqual(['Counter-Strike 2', 'Team Fortress 2']);
    expect(
      profile.body.games.shared.map((g: { appId: number }) => g.appId),
    ).toEqual([570, 440]);
    expect(profile.body.games.recent[0].iconUrl).toBe(
      'https://media.steampowered.com/steamcommunity/public/images/apps/730/abc123.jpg',
    );
    await request(server)
      .get(`/api/v1/users/${member.id}/steam`)
      .set('Cookie', outsider.cookies)
      .expect(404);

    await mutate(member, 'patch', 'integrations/steam')
      .send({ showOnProfile: false })
      .expect(200);
    await request(server)
      .get(`/api/v1/users/${member.id}/steam`)
      .set('Cookie', owner.cookies)
      .expect(404);
    const hidden = await request(server)
      .get(`/api/v1/guilds/${guildId}/steam-activity`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(
      hidden.body.members.map((entry: { userId: string }) => entry.userId),
    ).not.toContain(member.id);
    await request(server)
      .get(`/api/v1/users/${member.id}/steam`)
      .set('Cookie', member.cookies)
      .expect(200);
  });

  it('reports a private library without games', async () => {
    const account = await register('private');
    await link(account, uniqueSteamId());

    const profile = await request(server)
      .get(`/api/v1/users/${account.id}/steam`)
      .set('Cookie', account.cookies)
      .expect(200);

    expect(profile.body.games).toEqual({
      status: 'private',
      recent: [],
      shared: [],
      viewerLibrary: null,
    });
  });

  it('unlinks after the password, and removes the cached data', async () => {
    const account = await register('unlink');
    const steamId = uniqueSteamId();
    steam.libraries.set(steamId, [game(730, 'Counter-Strike 2', 600)]);
    await link(account, steamId);
    await request(server)
      .get(`/api/v1/users/${account.id}/steam`)
      .set('Cookie', account.cookies)
      .expect(200);

    await request(server)
      .delete('/api/v1/integrations/steam')
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .send({ currentPassword: 'password123' })
      .expect(403);
    const wrong = await mutate(account, 'delete', 'integrations/steam')
      .send({ currentPassword: 'wrong-password' })
      .expect(400);
    expect(wrong.body.message).toEqual(['currentPassword is incorrect']);
    await mutate(account, 'delete', 'integrations/steam')
      .send({ currentPassword: 'password123' })
      .expect(204);
    await mutate(account, 'delete', 'integrations/steam')
      .send({ currentPassword: 'password123' })
      .expect(404);

    const dataSource = app.get(DataSource);
    await expect(
      dataSource.getRepository(AuthIdentity).countBy({ userId: account.id }),
    ).resolves.toBe(0);
    await expect(
      dataSource.getRepository(SteamProfile).countBy({ userId: account.id }),
    ).resolves.toBe(0);
    await expect(
      dataSource.getRepository(SteamOwnedGame).countBy({ userId: account.id }),
    ).resolves.toBe(0);
    expect(await link(account, steamId)).toContain('steam=linked');
  });

  it('deletes the Steam link with the account', async () => {
    const account = await register('gone');
    const steamId = uniqueSteamId();
    await link(account, steamId);

    await mutate(account, 'delete', 'users/me')
      .send({ currentPassword: 'password123' })
      .expect(204);

    const dataSource = app.get(DataSource);
    await expect(
      dataSource
        .getRepository(AuthIdentity)
        .countBy({ providerUserId: steamId }),
    ).resolves.toBe(0);
    await expect(
      dataSource.getRepository(SteamProfile).countBy({ steamId }),
    ).resolves.toBe(0);
  });

  describe('from the desktop app', () => {
    const PORT = 51234;

    type Attempt = { verifier: string; state: string; returnTo: string };

    /** Starts signing in, or linking when a session token is given. */
    async function start(token?: string): Promise<Attempt> {
      const verifier = randomBytes(32).toString('base64url');
      const state = randomBytes(32).toString('base64url');
      const response = await desktop(
        token ? 'integrations/steam/desktop/start' : 'auth/steam/desktop/start',
        token,
      )
        .send({
          codeChallenge: createHash('sha256')
            .update(verifier)
            .digest('base64url'),
          port: PORT,
          state,
        })
        .expect(200);
      const url = new URL(response.body.redirectUrl as string);
      expect(url.href).toContain(STEAM_LOGIN);
      return {
        verifier,
        state,
        returnTo: url.searchParams.get('openid.return_to') ?? '',
      };
    }

    function desktop(path: string, token?: string): request.Test {
      const test = request(server)
        .post(`/api/v1/${path}`)
        .set('Origin', DESKTOP_ORIGIN);
      return token ? test.set('Authorization', `Bearer ${token}`) : test;
    }

    /** Steam sending the system browser back, without any cookies. */
    function answer(
      attempt: Attempt,
      steamId: string,
      overrides: Record<string, string> = {},
    ): request.Test {
      const url = new URL(attempt.returnTo);
      const claimed = `https://steamcommunity.com/openid/id/${steamId}`;
      return request(server)
        .get(url.pathname)
        .query({
          attempt: url.searchParams.get('attempt'),
          'openid.mode': 'id_res',
          'openid.return_to': attempt.returnTo,
          'openid.claimed_id': claimed,
          'openid.identity': claimed,
          ...overrides,
        });
    }

    async function codeFor(attempt: Attempt, steamId: string): Promise<string> {
      const response = await answer(attempt, steamId).expect(302);
      const url = new URL(response.headers.location);
      expect(url.origin).toBe(`http://127.0.0.1:${PORT}`);
      expect(url.searchParams.get('state')).toBe(attempt.state);
      expect(response.headers['set-cookie']).toBeUndefined();
      return url.searchParams.get('code') ?? '';
    }

    function complete(
      code: string,
      codeVerifier: string,
      token?: string,
    ): request.Test {
      return desktop(
        token
          ? 'integrations/steam/desktop/complete'
          : 'auth/steam/desktop/complete',
        token,
      )
        .send({ code, codeVerifier })
        .expect(200);
    }

    async function desktopLogin(account: Account): Promise<string> {
      const response = await desktop('auth/login')
        .send({ email: account.email, password: 'password123' })
        .expect(200);
      return response.headers[SESSION_HEADER.toLowerCase()];
    }

    async function isLinked(account: Account): Promise<boolean> {
      const response = await request(server)
        .get('/api/v1/integrations/steam')
        .set('Cookie', account.cookies)
        .expect(200);
      return response.body.linked as boolean;
    }

    it('links only once the app trades in the code', async () => {
      const account = await register('desk-link');
      const token = await desktopLogin(account);
      const attempt = await start(token);
      const code = await codeFor(attempt, uniqueSteamId());
      expect(await isLinked(account)).toBe(false);

      const response = await complete(code, attempt.verifier, token);

      expect(response.body).toEqual({ outcome: 'linked' });
      expect(await isLinked(account)).toBe(true);
    });

    it('signs in with a linked Steam account', async () => {
      const account = await register('desk-login');
      const steamId = uniqueSteamId();
      await link(account, steamId);
      const attempt = await start();
      const code = await codeFor(attempt, steamId);

      const response = await complete(code, attempt.verifier);

      expect(response.body).toEqual({ outcome: 'signed_in' });
      const me = await request(server)
        .get('/api/v1/users/me')
        .set(
          'Authorization',
          `Bearer ${response.headers[SESSION_HEADER.toLowerCase()]}`,
        )
        .expect(200);
      expect(me.body.id).toBe(account.id);
      const again = await complete(code, attempt.verifier);
      expect(again.body).toEqual({ outcome: 'failed' });
    });

    it('does not sign in with an unlinked Steam account', async () => {
      const attempt = await start();
      const code = await codeFor(attempt, uniqueSteamId());

      const response = await complete(code, attempt.verifier);

      expect(response.body).toEqual({ outcome: 'not_linked' });
      expect(response.headers[SESSION_HEADER.toLowerCase()]).toBeUndefined();
    });

    it('refuses a code without the secret of the app that started', async () => {
      const account = await register('desk-steal');
      const steamId = uniqueSteamId();
      await link(account, steamId);
      const attempt = await start();
      const code = await codeFor(attempt, steamId);

      const stolen = await complete(
        code,
        randomBytes(32).toString('base64url'),
      );

      expect(stolen.body).toEqual({ outcome: 'failed' });
    });

    it('refuses to link for anyone but the user who started', async () => {
      const [first, second] = [
        await register('desk-first'),
        await register('desk-second'),
      ];
      const attempt = await start(await desktopLogin(first));
      const code = await codeFor(attempt, uniqueSteamId());

      const response = await complete(
        code,
        attempt.verifier,
        await desktopLogin(second),
      );

      expect(response.body).toEqual({ outcome: 'failed' });
      expect(await isLinked(first)).toBe(false);
      expect(await isLinked(second)).toBe(false);
    });

    it('does not turn a sign-in code into a link, or the reverse', async () => {
      const account = await register('desk-mix');
      const token = await desktopLogin(account);
      const login = await start();
      const linking = await start(token);

      const linked = await complete(
        await codeFor(login, uniqueSteamId()),
        login.verifier,
        token,
      );
      const signedIn = await complete(
        await codeFor(linking, uniqueSteamId()),
        linking.verifier,
      );

      expect(linked.body).toEqual({ outcome: 'failed' });
      expect(signedIn.body).toEqual({ outcome: 'failed' });
    });

    it('reports cancelling, and accepts each attempt once', async () => {
      const attempt = await start();

      const response = await answer(attempt, uniqueSteamId(), {
        'openid.mode': 'cancel',
      }).expect(302);

      expect(response.headers.location).toBe(
        `http://127.0.0.1:${PORT}/steam?state=${attempt.state}&outcome=cancelled`,
      );
      await answer(attempt, uniqueSteamId()).expect(400);
    });

    it('refuses an answer Steam gave to another attempt', async () => {
      const [mine, other] = [await start(), await start()];

      const response = await answer(mine, uniqueSteamId(), {
        'openid.return_to': other.returnTo,
      }).expect(302);

      expect(response.headers.location).toContain('outcome=failed');
      expect(response.headers.location).not.toContain('code=');
    });

    it('rejects other origins, privileged ports and linking without a session', async () => {
      const body = {
        codeChallenge: 'a'.repeat(43),
        port: PORT,
        state: 'b'.repeat(43),
      };
      await desktop('auth/steam/desktop/start')
        .set('Origin', 'https://evil.test')
        .send(body)
        .expect(403);
      await desktop('auth/steam/desktop/start')
        .send({ ...body, port: 80 })
        .expect(400);
      await desktop('integrations/steam/desktop/start').send(body).expect(401);
    });
  });

  it('requires a session for Steam data', async () => {
    await request(server).get('/api/v1/integrations/steam').expect(401);
    await request(server)
      .post('/api/v1/integrations/steam/link')
      .set('Origin', origin)
      .expect(401);
  });
});

function cookiePairs(setCookie: string | string[] | undefined): string[] {
  const list = Array.isArray(setCookie)
    ? setCookie
    : setCookie
      ? [setCookie]
      : [];
  return list.map((value) => value.split(';')[0]);
}

function intentCookie(setCookie: string | string[] | undefined): string {
  const pair = cookiePairs(setCookie).find((value) =>
    value.startsWith(`${STEAM_INTENT_COOKIE}=`),
  );
  if (!pair) {
    throw new Error(`Missing ${STEAM_INTENT_COOKIE} cookie`);
  }
  return pair;
}

function signedFrom(setCookie: string | string[] | undefined): {
  cookies: string;
  csrf: string;
} {
  const pairs = cookiePairs(setCookie).filter(
    (pair) => !pair.startsWith(`${STEAM_INTENT_COOKIE}=`),
  );
  const csrfPair = pairs.find((pair) => pair.startsWith(`${CSRF_COOKIE}=`));
  if (!csrfPair) {
    throw new Error(`Missing ${CSRF_COOKIE} cookie`);
  }
  return {
    cookies: pairs.join('; '),
    csrf: decodeURIComponent(csrfPair.slice(CSRF_COOKIE.length + 1)),
  };
}
