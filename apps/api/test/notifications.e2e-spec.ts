import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Server } from 'node:http';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { DataSource, Like } from 'typeorm';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { CSRF_COOKIE } from '../src/modules/auth/session-token';
import { User } from '../src/modules/users/user.entity';

const EMAIL_DOMAIN = '@notifications.e2e.michalwarchol.com';
const HOUR_MS = 60 * 60 * 1000;

interface Listed {
  id: string;
  type: string;
  read: boolean;
  guildId: string;
  channelId: string | null;
  messageId: string | null;
  eventId: string | null;
  actorId: string | null;
  data: Record<string, unknown>;
}

interface NotificationList {
  notifications: Listed[];
  unreadCount: number;
  nextCursor: string | null;
}

describe('Notifications (e2e)', () => {
  let app: INestApplication<App>;
  let origin: string;
  let server: Server;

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

  afterAll(async () => {
    await app.get(DataSource).query(
      `DELETE FROM guilds WHERE owner_id IN (
         SELECT id FROM users WHERE email LIKE $1
       )`,
      [`%${EMAIL_DOMAIN}`],
    );
    await app
      .get(DataSource)
      .getRepository(User)
      .delete({ email: Like(`%${EMAIL_DOMAIN}`) });
    await app.close();
  });

  it('requires a session and validates input', async () => {
    const ada = await register('ada');
    await request(server).get('/api/v1/notifications').expect(401);
    await request(server)
      .get('/api/v1/notifications')
      .query({ cursor: 'nonsense' })
      .set('Cookie', ada.cookies)
      .expect(400);
    await request(server)
      .post('/api/v1/notifications/read')
      .set('Origin', origin)
      .set('Cookie', ada.cookies)
      .set('X-CSRF-Token', ada.csrf)
      .send({ throughId: 'not-a-uuid' })
      .expect(400);
    expect(await list(ada)).toEqual({
      notifications: [],
      unreadCount: 0,
      nextCursor: null,
    });
  });

  it('tells a member they joined, once, and who changed their role', async () => {
    const owner = await register('owner');
    const ada = await register('ada');
    const guildId = await createGuild(owner, 'Notify Night');
    const token = await invite(owner, guildId);

    await accept(ada, token);
    await accept(ada, token);

    let adaList = await list(ada);
    expect(adaList.unreadCount).toBe(1);
    expect(adaList.notifications).toEqual([
      expect.objectContaining({
        type: 'guild_joined',
        read: false,
        guildId,
        data: { guildName: 'Notify Night' },
      }),
    ]);
    // The creator is not told they joined their own guild.
    expect((await list(owner)).notifications).toEqual([]);

    await setTier(owner, guildId, ada.id, 'moderator');
    await setTier(owner, guildId, ada.id, 'moderator');
    await setTier(owner, guildId, ada.id, 'member');

    adaList = await list(ada);
    expect(adaList.unreadCount).toBe(3);
    expect(adaList.notifications.map((entry) => entry.data)).toEqual([
      {
        guildName: 'Notify Night',
        actorName: expect.any(String),
        fromTier: 'moderator',
        toTier: 'member',
      },
      {
        guildName: 'Notify Night',
        actorName: expect.any(String),
        fromTier: 'member',
        toTier: 'moderator',
      },
      { guildName: 'Notify Night' },
    ]);
    expect(adaList.notifications[0]).toMatchObject({
      type: 'role_changed',
      actorId: owner.id,
    });

    // Marking through the middle one leaves the newest unread.
    await markRead(ada, adaList.notifications[1].id);
    adaList = await list(ada);
    expect(adaList.unreadCount).toBe(1);
    expect(adaList.notifications.map((entry) => entry.read)).toEqual([
      false,
      true,
      true,
    ]);

    // Someone else's id marks nothing.
    const bob = await register('bob');
    await markRead(bob, adaList.notifications[0].id);
    expect((await list(ada)).unreadCount).toBe(1);

    // Removed from the guild: its notifications go too.
    await request(server)
      .delete(`/api/v1/guilds/${guildId}/members/${ada.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(204);
    expect(await list(ada)).toEqual({
      notifications: [],
      unreadCount: 0,
      nextCursor: null,
    });
  });

  it('tells people dropped from an updated event, and pushes it live', async () => {
    const owner = await register('owner');
    const ada = await register('ada');
    const bob = await register('bob');
    const guildId = await createGuild(owner, 'Event Guild');
    const token = await invite(owner, guildId);
    await accept(ada, token);
    await accept(bob, token);
    const channelId = await createChannel(owner, guildId, 'raids');
    const created = await request(server)
      .post(`/api/v1/channels/${channelId}/events`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({
        name: 'Raid night',
        startsAt: new Date(Date.now() + 24 * HOUR_MS).toISOString(),
        durationMinutes: 90,
        maxSlots: 4,
      })
      .expect(201);
    const eventId = created.body.event.id as string;
    const messageId = created.body.message.id as string;
    await request(server)
      .put(`/api/v1/events/${eventId}/participants/me`)
      .set('Origin', origin)
      .set('Cookie', ada.cookies)
      .set('X-CSRF-Token', ada.csrf)
      .expect(200);

    const socket = await connect(ada.cookies);
    const pushed: { notification: Listed; unreadCount: number }[] = [];
    socket.on('notification.created', (event: (typeof pushed)[number]) =>
      pushed.push(event),
    );
    const reads: { unreadCount: number }[] = [];
    socket.on('notification.read', (event: { unreadCount: number }) =>
      reads.push(event),
    );
    try {
      await request(server)
        .patch(`/api/v1/events/${eventId}`)
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .send({ name: 'Boss night' })
        .expect(200);

      await waitFor(() => pushed.length === 1);
      expect(pushed[0]).toEqual({
        notification: expect.objectContaining({
          type: 'event_updated',
          guildId,
          channelId,
          messageId,
          eventId,
          actorId: owner.id,
          data: {
            guildName: 'Event Guild',
            channelName: 'raids',
            eventName: 'Boss night',
            actorName: expect.any(String),
          },
        }),
        unreadCount: 2,
      });
      // Bob never signed up; the owner made the change.
      expect(
        (await list(bob)).notifications.map((entry) => entry.type),
      ).toEqual(['guild_joined']);
      expect((await list(owner)).notifications).toEqual([]);

      await markRead(ada, pushed[0].notification.id);
      await waitFor(() => reads.length === 1);
      expect(reads[0]).toEqual({ unreadCount: 0 });
      // Marking again changes nothing and sends nothing.
      await markRead(ada, pushed[0].notification.id);
      await delay(150);
      expect(reads).toHaveLength(1);
    } finally {
      socket.close();
    }

    // Removing the event takes its notification with it.
    await request(server)
      .delete(`/api/v1/events/${eventId}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(204);
    expect((await list(ada)).notifications.map((entry) => entry.type)).toEqual([
      'guild_joined',
    ]);
  });

  it('pages older notifications with a cursor', async () => {
    const owner = await register('owner');
    const ada = await register('ada');
    const guildId = await createGuild(owner, 'Paging Guild');
    await accept(ada, await invite(owner, guildId));
    for (let index = 0; index < 22; index += 1) {
      await setTier(
        owner,
        guildId,
        ada.id,
        index % 2 === 0 ? 'moderator' : 'member',
      );
    }

    const first = await list(ada);
    expect(first.notifications).toHaveLength(20);
    expect(first.unreadCount).toBe(23);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await list(ada, first.nextCursor ?? undefined);
    expect(second.notifications).toHaveLength(3);
    expect(second.nextCursor).toBeNull();
    expect(second.notifications.at(-1)?.type).toBe('guild_joined');
    const ids = new Set(
      [...first.notifications, ...second.notifications].map(
        (entry) => entry.id,
      ),
    );
    expect(ids.size).toBe(23);
  });

  async function list(
    account: Account,
    cursor?: string,
  ): Promise<NotificationList> {
    const response = await request(server)
      .get('/api/v1/notifications')
      .query(cursor ? { cursor } : {})
      .set('Cookie', account.cookies)
      .expect(200);
    return response.body as NotificationList;
  }

  async function markRead(account: Account, throughId: string) {
    await request(server)
      .post('/api/v1/notifications/read')
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send({ throughId })
      .expect(204);
  }

  async function setTier(
    actor: Account,
    guildId: string,
    targetId: string,
    tier: string,
  ) {
    await request(server)
      .put(`/api/v1/guilds/${guildId}/members/${targetId}/tier`)
      .set('Origin', origin)
      .set('Cookie', actor.cookies)
      .set('X-CSRF-Token', actor.csrf)
      .send({ tier })
      .expect((response) => {
        if (response.status >= 300) {
          throw new Error(`Unexpected ${response.status}`);
        }
      });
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

  async function invite(owner: Account, guildId: string): Promise<string> {
    const invitation = await request(server)
      .post(`/api/v1/guilds/${guildId}/invitations`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(201);
    return invitation.body.token as string;
  }

  async function accept(member: Account, token: string): Promise<void> {
    await request(server)
      .post(`/api/v1/invitations/${token}/accept`)
      .set('Origin', origin)
      .set('Cookie', member.cookies)
      .set('X-CSRF-Token', member.csrf)
      .expect(200);
  }

  async function createChannel(
    account: Account,
    guildId: string,
    name: string,
  ): Promise<string> {
    const response = await request(server)
      .post(`/api/v1/guilds/${guildId}/channels`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send({ name, type: 'text', emoji: '💬' })
      .expect(201);
    return response.body.id as string;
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
