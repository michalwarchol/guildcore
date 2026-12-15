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

const EMAIL_DOMAIN = '@mentions.e2e.michalwarchol.com';

interface MentionCount {
  guildId: string;
  channelId: string;
  count: number;
  oldestMessageId: string | null;
}

describe('Mentions (e2e)', () => {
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

  it('counts unread mentions per channel and clears them once read', async () => {
    const owner = await register('owner');
    const ada = await register('ada');
    const bob = await register('bob');
    const outsider = await register('outsider');
    const guildId = await createGuild(owner, 'Mention Night');
    await join(owner, ada, guildId);
    await join(owner, bob, guildId);
    const general = await createChannel(owner, guildId, 'general', 'text');
    const raids = await createChannel(owner, guildId, 'raids', 'text');

    await request(server)
      .get(`/api/v1/guilds/${guildId}/mentions/unread`)
      .expect(401);
    await request(server)
      .get(`/api/v1/guilds/${guildId}/mentions/unread`)
      .set('Cookie', outsider.cookies)
      .expect(404);
    expect(await unread(ada, guildId)).toEqual([]);

    const first = await send(owner, general, `hey <@${ada.id}>`);
    // Bob is mentioned too; the outsider and the author are not recorded.
    const second = await send(
      owner,
      general,
      `<@${ada.id}> <@${bob.id}> <@${outsider.id}> <@${owner.id}>`,
    );
    await send(owner, raids, `<@${ada.id}> raids tonight`);
    // Bracketed text with a non-UUID is plain text.
    await send(owner, raids, '<@nobody> hi');

    expect(sortByChannel(await unread(ada, guildId))).toEqual(
      sortByChannel([
        { channelId: general, count: 2, oldestMessageId: first.body.id },
        { channelId: raids, count: 1, oldestMessageId: expect.any(String) },
      ]),
    );
    expect(await unread(bob, guildId)).toEqual([
      { channelId: general, count: 1, oldestMessageId: second.body.id },
    ]);
    expect(await unread(owner, guildId)).toEqual([]);
    expect(await unread(outsider, guildId).catch(() => 'hidden')).toBe(
      'hidden',
    );

    // Bob marking Ada's mention changes nothing for her.
    await markRead(bob, [first.body.id]);
    expect(countIn(await unread(ada, guildId), general)).toBe(2);

    await markRead(ada, [first.body.id]);
    await markRead(ada, [first.body.id]);
    expect(await unread(ada, guildId)).toContainEqual({
      channelId: general,
      count: 1,
      oldestMessageId: second.body.id,
    });

    // Editing the mention away drops it; editing it back makes it unread.
    await edit(owner, second.body.id, `only <@${bob.id}>`);
    expect(countIn(await unread(ada, guildId), general)).toBe(0);
    expect(countIn(await unread(bob, guildId), general)).toBe(1);

    // An edit that keeps a read mention keeps it read.
    await edit(owner, first.body.id, `still <@${ada.id}>, edited`);
    expect(countIn(await unread(ada, guildId), general)).toBe(0);

    await request(server)
      .delete(`/api/v1/messages/${second.body.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(204);
    expect(await unread(bob, guildId)).toEqual([]);

    await request(server)
      .post('/api/v1/mentions/read')
      .set('Origin', origin)
      .set('Cookie', ada.cookies)
      .set('X-CSRF-Token', ada.csrf)
      .send({ messageIds: ['not-a-uuid'] })
      .expect(400);
    await request(server)
      .post('/api/v1/mentions/read')
      .set('Origin', origin)
      .set('Cookie', ada.cookies)
      .send({ messageIds: [first.body.id] })
      .expect(403);
  });

  it('pushes the count to every socket of the mentioned user', async () => {
    const owner = await register('owner');
    const ada = await register('ada');
    const guildId = await createGuild(owner, 'Live Mentions');
    await join(owner, ada, guildId);
    const general = await createChannel(owner, guildId, 'general', 'text');
    const tabs = [await connect(ada.cookies), await connect(ada.cookies)];
    const ownerSocket = await connect(owner.cookies);
    const received: MentionCount[][] = tabs.map(() => []);
    const ownerReceived: MentionCount[] = [];
    tabs.forEach((socket, index) =>
      socket.on('mention.count', (event: MentionCount) =>
        received[index].push(event),
      ),
    );
    ownerSocket.on('mention.count', (event: MentionCount) =>
      ownerReceived.push(event),
    );

    try {
      const message = await send(owner, general, `gg <@${ada.id}>`);
      await waitFor(() => received.every((events) => events.length === 1));
      for (const events of received) {
        expect(events[0]).toEqual({
          guildId,
          channelId: general,
          count: 1,
          oldestMessageId: message.body.id,
        });
      }

      await markRead(ada, [message.body.id]);
      await waitFor(() => received.every((events) => events.length === 2));
      for (const events of received) {
        expect(events[1]).toEqual({
          guildId,
          channelId: general,
          count: 0,
          oldestMessageId: null,
        });
      }

      // Reading again changes nothing, so nothing is sent.
      await markRead(ada, [message.body.id]);
      await delay(150);
      expect(received[0]).toHaveLength(2);
      expect(ownerReceived).toEqual([]);
    } finally {
      for (const socket of [...tabs, ownerSocket]) {
        socket.close();
      }
    }
  });

  async function unread(
    account: Account,
    guildId: string,
  ): Promise<{ channelId: string; count: number; oldestMessageId: string }[]> {
    const response = await request(server)
      .get(`/api/v1/guilds/${guildId}/mentions/unread`)
      .set('Cookie', account.cookies);
    if (response.status !== 200) {
      throw new Error(`Unexpected ${response.status}`);
    }
    return response.body.channels;
  }

  async function markRead(account: Account, messageIds: string[]) {
    await request(server)
      .post('/api/v1/mentions/read')
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send({ messageIds })
      .expect(204);
  }

  async function edit(account: Account, messageId: string, text: string) {
    await request(server)
      .patch(`/api/v1/messages/${messageId}`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send({ parts: [{ type: 'text', text }] })
      .expect(200);
  }

  async function send(
    account: Account,
    channelId: string,
    text: string,
    clientMessageId?: string,
    status = 201,
  ): Promise<request.Response> {
    return request(server)
      .post(`/api/v1/channels/${channelId}/messages`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send({
        clientMessageId,
        parts: [{ type: 'text', text }],
      })
      .expect(status);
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

  async function createChannel(
    account: Account,
    guildId: string,
    name: string,
    type: 'text' | 'voice',
  ): Promise<string> {
    const response = await request(server)
      .post(`/api/v1/guilds/${guildId}/channels`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send({ name, type, emoji: type === 'text' ? '💬' : '🎧' })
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

function countIn(
  channels: { channelId: string; count: number }[],
  channelId: string,
): number {
  return channels.find((entry) => entry.channelId === channelId)?.count ?? 0;
}

function sortByChannel<T extends { channelId: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.channelId.localeCompare(b.channelId));
}
