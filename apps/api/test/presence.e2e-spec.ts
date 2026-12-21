import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Server } from 'node:http';
import type { Redis } from 'ioredis';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { CSRF_COOKIE } from '../src/modules/auth/session-token';
import {
  PRESENCE_ONLINE_KEY,
  PRESENCE_STALE_MS,
  PresenceService,
  presenceUserKey,
} from '../src/modules/presence/presence.service';
import { User } from '../src/modules/users/user.entity';
import { REDIS_CLIENT } from '../src/redis/redis.constants';

const EMAIL_DOMAIN = '@presence.e2e.michalwarchol.com';

type PresenceEvent = {
  guildId: string;
  userId: string;
  status: 'online' | 'offline';
};

describe('Presence (e2e)', () => {
  let app: INestApplication<App>;
  let origin: string;
  let server: Server;
  const sockets: Socket[] = [];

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
    server = app.getHttpServer() as Server;
  });

  afterEach(() => {
    for (const socket of sockets.splice(0)) {
      socket.close();
    }
  });

  afterAll(async () => {
    await app
      .get(DataSource)
      .getRepository(User)
      .delete({ email: Like(`%${EMAIL_DOMAIN}`) });
    await app.close();
  });

  it('tells members of shared guilds when someone comes online and goes offline', async () => {
    const owner = await register('owner');
    const member = await register('member');
    const outsider = await register('outsider');
    const guildId = await createGuild(owner, 'Presence Guild');
    const otherGuildId = await createGuild(outsider, 'Other Guild');
    await join(owner, member, guildId);

    const watcher = await connect(member.cookies);
    const watched: PresenceEvent[] = [];
    watcher.on('user.presence_changed', (event: PresenceEvent) =>
      watched.push(event),
    );
    expect(await emitAck(watcher, 'guild.subscribe', { guildId })).toEqual({
      ok: true,
    });
    const stranger = await connect(outsider.cookies);
    const overheard: PresenceEvent[] = [];
    stranger.on('user.presence_changed', (event: PresenceEvent) =>
      overheard.push(event),
    );
    await emitAck(stranger, 'guild.subscribe', { guildId: otherGuildId });

    expect(await listIds(member, guildId)).toEqual({
      online: [member.id],
      offline: [owner.id],
    });

    const first = await connect(owner.cookies);
    await waitFor(() => watched.length === 1);
    expect(watched).toEqual([{ guildId, userId: owner.id, status: 'online' }]);
    expect(await listIds(member, guildId)).toEqual({
      online: [owner.id, member.id],
      offline: [],
    });

    const second = await connect(owner.cookies);
    first.close();
    await delay(200);
    expect(watched).toHaveLength(1);

    second.close();
    await waitFor(() => watched.length === 2);
    expect(watched[1]).toEqual({
      guildId,
      userId: owner.id,
      status: 'offline',
    });
    expect(await listIds(member, guildId)).toEqual({
      online: [member.id],
      offline: [owner.id],
    });
    expect(overheard.some((event) => event.userId === owner.id)).toBe(false);
  });

  it('expires a connection that stopped refreshing', async () => {
    const owner = await register('stale');
    const member = await register('watcher');
    const guildId = await createGuild(owner, 'Stale Guild');
    await join(owner, member, guildId);
    const watcher = await connect(member.cookies);
    const watched: PresenceEvent[] = [];
    watcher.on('user.presence_changed', (event: PresenceEvent) =>
      watched.push(event),
    );
    await emitAck(watcher, 'guild.subscribe', { guildId });

    const redis = app.get<Redis>(REDIS_CLIENT);
    await redis.zadd(
      presenceUserKey(owner.id),
      Date.now() - PRESENCE_STALE_MS - 1000,
      'socket-from-a-crashed-instance',
    );
    await redis.sadd(PRESENCE_ONLINE_KEY, owner.id);
    expect((await listIds(member, guildId)).offline).toEqual([owner.id]);

    await app.get(PresenceService).sweep();

    await waitFor(() => watched.length === 1);
    expect(watched).toEqual([{ guildId, userId: owner.id, status: 'offline' }]);
    expect(await redis.exists(presenceUserKey(owner.id))).toBe(0);
    expect(await redis.sismember(PRESENCE_ONLINE_KEY, owner.id)).toBe(0);
  });

  async function listIds(
    account: Account,
    guildId: string,
  ): Promise<{ online: string[]; offline: string[] }> {
    const response = await request(server)
      .get(`/api/v1/guilds/${guildId}/members`)
      .set('Cookie', account.cookies)
      .expect(200);
    const ids = (people: { id: string }[]): string[] =>
      people.map((person) => person.id);
    return {
      online: ids(response.body.online),
      offline: ids(response.body.offline),
    };
  }

  async function createGuild(owner: Account, name: string): Promise<string> {
    const response = await request(server)
      .post('/api/v1/guilds')
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name })
      .expect(201);
    return response.body.id as string;
  }

  async function join(
    owner: Account,
    member: Account,
    guildId: string,
  ): Promise<void> {
    const invitation = await request(server)
      .post(`/api/v1/guilds/${guildId}/invitations`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(201);
    await request(server)
      .post(`/api/v1/invitations/${invitation.body.token}/accept`)
      .set('Origin', origin)
      .set('Cookie', member.cookies)
      .set('X-CSRF-Token', member.csrf)
      .expect(200);
  }

  async function register(label: string): Promise<Account> {
    const response = await request(server)
      .post('/api/v1/auth/register')
      .set('Origin', origin)
      .send({
        email: `${label}-${Date.now()}-${Math.random().toString(16).slice(2)}${EMAIL_DOMAIN}`,
        username: `${label}_${Math.random().toString(16).slice(2, 10)}`.slice(
          0,
          32,
        ),
        password: 'password123',
      })
      .expect(201);
    return {
      id: response.body.id as string,
      cookies: cookieHeader(response.headers['set-cookie']),
      csrf: cookieValue(response.headers['set-cookie'], CSRF_COOKIE),
    };
  }

  function connect(cookie: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = io(listenUrl(server), {
        transports: ['websocket'],
        extraHeaders: { cookie },
        reconnection: false,
        timeout: 3000,
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', (error: Error) => {
        socket.close();
        reject(error);
      });
    });
  }
});

interface Account {
  id: string;
  cookies: string;
  csrf: string;
}

function emitAck(
  socket: Socket,
  event: string,
  body: unknown,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${event}`)),
      3000,
    );
    socket.emit(event, body, (response: unknown) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

async function waitFor(ready: () => boolean): Promise<void> {
  const started = Date.now();
  while (!ready()) {
    if (Date.now() - started > 3000) {
      throw new Error('Timed out waiting for a socket event');
    }
    await delay(20);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function listenUrl(server: Server): string {
  const address = server.address();
  if (typeof address === 'object' && address) {
    return `http://127.0.0.1:${address.port}`;
  }
  throw new Error('HTTP server is not listening');
}

function cookieHeader(setCookie: string | string[] | undefined): string {
  const list = Array.isArray(setCookie)
    ? setCookie
    : setCookie
      ? [setCookie]
      : [];
  return list.map((value) => value.split(';')[0]).join('; ');
}

function cookieValue(
  setCookie: string | string[] | undefined,
  name: string,
): string {
  const header = cookieHeader(setCookie);
  const pair = header.split('; ').find((value) => value.startsWith(`${name}=`));
  if (!pair) {
    throw new Error(`Missing ${name} cookie`);
  }
  return decodeURIComponent(pair.slice(name.length + 1));
}
