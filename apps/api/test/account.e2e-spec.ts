import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { DataSource, Like } from 'typeorm';
import { App } from 'supertest/types';
import type { Redis } from 'ioredis';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { AuthAuditEvent } from '../src/modules/auth/auth-audit-event.entity';
import { userSessionsKey } from '../src/modules/auth/session-store';
import { CSRF_COOKIE } from '../src/modules/auth/session-token';
import { User } from '../src/modules/users/user.entity';
import { REDIS_CLIENT } from '../src/redis/redis.constants';

const EMAIL_DOMAIN = '@e2e-account.michalwarchol.com';
const HOUR_MS = 60 * 60 * 1000;

type Account = {
  id: string;
  email: string;
  username: string;
  cookies: string;
  csrf: string;
};

describe('Account settings (e2e)', () => {
  let app: INestApplication<App>;
  let origin: string;
  let server: ReturnType<INestApplication['getHttpServer']>;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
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
    const username = uniqueUsername(label);
    const response = await request(server)
      .post('/api/v1/auth/register')
      .set('Origin', origin)
      .send({ email, username, password: 'password123' })
      .expect(201);
    return {
      id: response.body.id as string,
      email,
      username,
      ...signedFrom(response.headers['set-cookie']),
    };
  }

  function mutate(
    account: Account,
    method: 'patch' | 'post' | 'delete',
    path: string,
  ): request.Test {
    return request(server)
      [method](`/api/v1/${path}`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf);
  }

  async function createGuild(owner: Account, name: string): Promise<string> {
    const response = await mutate(owner, 'post', 'guilds')
      .send({ name })
      .expect(201);
    return response.body.id as string;
  }

  async function join(
    owner: Account,
    member: Account,
    guildId: string,
  ): Promise<void> {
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

  async function primaryGuildOf(account: Account): Promise<string | null> {
    const response = await request(server)
      .get('/api/v1/users/me')
      .set('Cookie', account.cookies)
      .expect(200);
    return response.body.primaryGuildId as string | null;
  }

  async function createChannel(
    owner: Account,
    guildId: string,
  ): Promise<string> {
    const response = await mutate(owner, 'post', `guilds/${guildId}/channels`)
      .send({ name: 'general', type: 'text', emoji: '💬' })
      .expect(201);
    return response.body.id as string;
  }

  it('changes the email after checking the password and uniqueness', async () => {
    const account = await register('email');
    const other = await register('email-taken');
    const nextEmail = `Renamed-${Date.now()}${EMAIL_DOMAIN}`;

    const wrong = await mutate(account, 'patch', 'users/me/email')
      .send({ email: nextEmail, currentPassword: 'not-my-password' })
      .expect(400);
    expect(wrong.body.message).toEqual(['currentPassword is incorrect']);
    await mutate(account, 'patch', 'users/me/email')
      .send({ email: other.email, currentPassword: 'password123' })
      .expect(409);
    await mutate(account, 'patch', 'users/me/email')
      .send({ email: 'not-an-email', currentPassword: 'password123' })
      .expect(400);

    const changed = await mutate(account, 'patch', 'users/me/email')
      .send({ email: nextEmail, currentPassword: 'password123' })
      .expect(200);

    expect(changed.body.email).toBe(nextEmail.toLowerCase());
    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email: nextEmail, password: 'password123' })
      .expect(200);
    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email: account.email, password: 'password123' })
      .expect(401);
  });

  it('changes the username after checking the password and uniqueness', async () => {
    const account = await register('name');
    const other = await register('name-taken');
    const nextUsername = uniqueUsername('renamed');

    await mutate(account, 'patch', 'users/me/username')
      .send({ username: nextUsername, currentPassword: 'wrong-password' })
      .expect(400);
    await mutate(account, 'patch', 'users/me/username')
      .send({ username: other.username, currentPassword: 'password123' })
      .expect(409);
    await mutate(account, 'patch', 'users/me/username')
      .send({ username: 'No Spaces!', currentPassword: 'password123' })
      .expect(400);

    const changed = await mutate(account, 'patch', 'users/me/username')
      .send({
        username: nextUsername.toUpperCase(),
        currentPassword: 'password123',
      })
      .expect(200);

    expect(changed.body.username).toBe(nextUsername);
    const activity = await request(server)
      .get('/api/v1/auth/activity')
      .set('Cookie', account.cookies)
      .expect(200);
    expect(activity.body[0].action).toBe('username_change');
  });

  it('refuses to delete an account that owns guilds', async () => {
    const owner = await register('owner');
    await createGuild(owner, 'Ashen Keep');

    const response = await mutate(owner, 'delete', 'users/me')
      .send({ currentPassword: 'password123' })
      .expect(409);

    expect(response.body.message).toContain('Ashen Keep');
    await request(server)
      .get('/api/v1/users/me')
      .set('Cookie', owner.cookies)
      .expect(200);
  });

  it('deletes the account, keeps its messages and events, and signs out everywhere', async () => {
    const owner = await register('host');
    const leaving = await register('leaving');
    const guildId = await createGuild(owner, 'Night Watch');
    await join(owner, leaving, guildId);
    const channelId = await createChannel(owner, guildId);
    await mutate(leaving, 'post', `channels/${channelId}/messages`)
      .send({ parts: [{ type: 'text', text: 'Goodbye, watch' }] })
      .expect(201);
    await mutate(leaving, 'post', `channels/${channelId}/events`)
      .send({
        name: 'Farewell raid',
        startsAt: new Date(Date.now() + 24 * HOUR_MS).toISOString(),
        durationMinutes: 90,
        maxSlots: 4,
      })
      .expect(201);
    const socket = await openSocket(httpPort(server), leaving.cookies);
    const disconnected = waitForDisconnect(socket);
    const otherDevice = await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email: leaving.email, password: 'password123' })
      .expect(200);
    const otherCookies = signedFrom(otherDevice.headers['set-cookie']).cookies;
    const redis = app.get<Redis>(REDIS_CLIENT);
    expect(await redis.hlen(userSessionsKey(leaving.id))).toBe(2);

    await mutate(leaving, 'delete', 'users/me')
      .send({ currentPassword: 'wrong-password' })
      .expect(400);
    const deleted = await mutate(leaving, 'delete', 'users/me')
      .send({ currentPassword: 'password123' })
      .expect(204);

    expect(String(deleted.headers['set-cookie'])).toMatch(
      /Expires=Thu, 01 Jan 1970/,
    );
    await expect(disconnected).resolves.toBe('io server disconnect');
    await request(server)
      .get('/api/v1/users/me')
      .set('Cookie', leaving.cookies)
      .expect(401);
    await request(server)
      .get('/api/v1/users/me')
      .set('Cookie', otherCookies)
      .expect(401);
    expect(await redis.exists(userSessionsKey(leaving.id))).toBe(0);
    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email: leaving.email, password: 'password123' })
      .expect(401);

    const history = await request(server)
      .get(`/api/v1/channels/${channelId}/messages`)
      .set('Cookie', owner.cookies)
      .expect(200);
    const farewell = history.body.messages.find(
      (message: { parts: { type: string; text?: string }[] }) =>
        message.parts.some((part) => part.text === 'Goodbye, watch'),
    );
    expect(farewell.author).toBeNull();
    const events = await request(server)
      .get(`/api/v1/guilds/${guildId}/events`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(events.body).toHaveLength(1);
    expect(events.body[0]).toMatchObject({
      name: 'Farewell raid',
      creator: null,
    });

    const audits = await app
      .get(DataSource)
      .getRepository(AuthAuditEvent)
      .find({
        where: { action: 'account_delete' },
        order: { createdAt: 'DESC' },
      });
    expect(audits[0]?.userId).toBeNull();
  });

  it('sets, changes and clears the primary guild', async () => {
    const owner = await register('host');
    const member = await register('member');
    expect(await primaryGuildOf(member)).toBeNull();

    const first = await createGuild(owner, 'Zephyr');
    const second = await createGuild(owner, 'Ashen Keep');
    const foreign = await createGuild(owner, 'Closed Doors');
    expect(await primaryGuildOf(owner)).toBe(first);

    await join(owner, member, first);
    await join(owner, member, second);
    expect(await primaryGuildOf(member)).toBe(first);

    const updated = await mutate(member, 'patch', 'users/me')
      .field('primaryGuildId', second)
      .expect(200);
    expect(updated.body.primaryGuildId).toBe(second);
    await mutate(member, 'patch', 'users/me')
      .send({ primaryGuildId: foreign })
      .expect(400);
    await mutate(member, 'patch', 'users/me')
      .send({ primaryGuildId: 'not-a-uuid' })
      .expect(400);
    expect(await primaryGuildOf(member)).toBe(second);

    // Removed from it, they still have another guild but nothing is chosen,
    // and joining one more does not choose for them.
    await mutate(
      owner,
      'delete',
      `guilds/${second}/members/${member.id}`,
    ).expect(204);
    expect(await primaryGuildOf(member)).toBeNull();
    await join(owner, member, second);
    expect(await primaryGuildOf(member)).toBeNull();

    // Deleting a guild clears it for everyone who had chosen it.
    await mutate(member, 'patch', 'users/me')
      .send({ primaryGuildId: first })
      .expect(200);
    await mutate(owner, 'delete', `guilds/${first}`).expect(204);
    expect(await primaryGuildOf(member)).toBeNull();
    expect(await primaryGuildOf(owner)).toBeNull();
  });

  it('requires a session and a CSRF token', async () => {
    const account = await register('guarded');

    await request(server)
      .delete('/api/v1/users/me')
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', 'not-the-token')
      .send({ currentPassword: 'password123' })
      .expect(403);
    await request(server)
      .patch('/api/v1/users/me/email')
      .set('Origin', origin)
      .set('Cookie', `${CSRF_COOKIE}=token-1`)
      .set('X-CSRF-Token', 'token-1')
      .send({ email: `x${EMAIL_DOMAIN}`, currentPassword: 'password123' })
      .expect(401);
  });
});

function uniqueUsername(label: string): string {
  return `${label.replace(/-/g, '_')}_${Math.random().toString(16).slice(2, 10)}`.slice(
    0,
    32,
  );
}

function signedFrom(setCookie: string | string[] | undefined): {
  cookies: string;
  csrf: string;
} {
  const list = Array.isArray(setCookie)
    ? setCookie
    : setCookie
      ? [setCookie]
      : [];
  const pairs = list.map((value) => value.split(';')[0]);
  const csrfPair = pairs.find((pair) => pair.startsWith(`${CSRF_COOKIE}=`));
  if (!csrfPair) {
    throw new Error(`Missing ${CSRF_COOKIE} cookie`);
  }
  return {
    cookies: pairs.join('; '),
    csrf: decodeURIComponent(csrfPair.slice(CSRF_COOKIE.length + 1)),
  };
}

function httpPort(server: { address: () => unknown }): number {
  const address = server.address();
  if (typeof address === 'object' && address && 'port' in address) {
    return address.port as number;
  }
  throw new Error('HTTP server is not listening');
}

function openSocket(port: number, cookie: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      extraHeaders: { cookie },
      reconnection: false,
      timeout: 3000,
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (error: Error) => {
      socket.close();
      reject(error);
    });
  });
}

function waitForDisconnect(socket: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error('Socket stayed connected'));
    }, 3000);
    socket.once('disconnect', (reason: string) => {
      clearTimeout(timer);
      resolve(reason);
    });
  });
}
