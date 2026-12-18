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

const EMAIL_DOMAIN = '@read-state.e2e.michalwarchol.com';

interface ChannelReadState {
  channelId: string;
  lastMessageId: string | null;
  lastMessageAt: string | null;
  lastReadAt: string;
  lastReadMessageId: string | null;
}

interface ActivityEvent {
  guildId: string;
  channelId: string;
  messageId: string;
  createdAt: string;
  authorId: string | null;
}

interface ReadEvent {
  guildId: string;
  channelId: string;
  lastReadAt: string;
  lastReadMessageId: string;
}

type Ack = { ok: true } | { ok: false; message: string };

describe('Read state (e2e)', () => {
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

  it('tracks unread channels per member and never moves a marker back', async () => {
    const owner = await register('owner');
    const ada = await register('ada');
    const outsider = await register('outsider');
    const guildId = await createGuild(owner, 'Read Night');
    const history = await createChannel(owner, guildId, 'history', 'text');
    // Sent before Ada joins: not unread for her.
    await send(owner, history, 'old news');
    await delay(5);
    await join(owner, ada, guildId);
    const general = await createChannel(owner, guildId, 'general', 'text');
    const quiet = await createChannel(owner, guildId, 'quiet', 'text');
    const voice = await createChannel(owner, guildId, 'voice', 'voice');

    await request(server)
      .get(`/api/v1/guilds/${guildId}/read-state`)
      .expect(401);
    await request(server)
      .get(`/api/v1/guilds/${guildId}/read-state`)
      .set('Cookie', outsider.cookies)
      .expect(404);

    const first = await send(owner, general, 'hello');
    const second = await send(owner, general, 'anyone here?');

    let state = await readState(ada, guildId);
    expect(state.map((row) => row.channelId).sort()).toEqual(
      [history, general, quiet].sort(),
    );
    expect(state.some((row) => row.channelId === voice)).toBe(false);
    expect(unread(state, history)).toBe(false);
    expect(unread(state, quiet)).toBe(false);
    expect(entry(state, quiet).lastMessageId).toBeNull();
    expect(unread(state, general)).toBe(true);
    expect(entry(state, general)).toMatchObject({
      lastMessageId: second.body.id,
      lastReadMessageId: null,
    });
    // Posting marks the channel read for the author.
    expect(unread(await readState(owner, guildId), general)).toBe(false);

    await markRead(ada, general, first.body.id);
    expect(unread(await readState(ada, guildId), general)).toBe(true);
    await markRead(ada, general, second.body.id);
    state = await readState(ada, guildId);
    expect(unread(state, general)).toBe(false);
    expect(entry(state, general).lastReadMessageId).toBe(second.body.id);

    // An older message leaves the marker where it is.
    await markRead(ada, general, first.body.id);
    expect(
      entry(await readState(ada, guildId), general).lastReadMessageId,
    ).toBe(second.body.id);

    // Deleting the message read last does not make the channel unread.
    await remove(owner, second.body.id);
    expect(unread(await readState(ada, guildId), general)).toBe(false);

    // Deleting the newest of two unread messages leaves the channel unread.
    const third = await send(owner, general, 'raid at 8');
    const fourth = await send(owner, general, 'typo');
    await remove(owner, fourth.body.id);
    state = await readState(ada, guildId);
    expect(unread(state, general)).toBe(true);
    expect(entry(state, general).lastMessageId).toBe(third.body.id);

    // Ada's own message reads everything before it.
    await send(ada, general, 'on my way');
    expect(unread(await readState(ada, guildId), general)).toBe(false);

    // A message of another channel, a missing channel, outsiders and CSRF.
    await postRead(ada, quiet, third.body.id).expect(404);
    await postRead(ada, voice, third.body.id).expect(404);
    await postRead(outsider, general, third.body.id).expect(404);
    await postRead(ada, general, 'not-a-uuid').expect(400);
    await request(server)
      .post(`/api/v1/channels/${general}/read`)
      .set('Origin', origin)
      .set('Cookie', ada.cookies)
      .send({ messageId: third.body.id })
      .expect(403);
  });

  it('pushes channel activity to the guild room and marker moves to the reader', async () => {
    const owner = await register('owner');
    const ada = await register('ada');
    const outsider = await register('outsider');
    const guildId = await createGuild(owner, 'Live Reads');
    await join(owner, ada, guildId);
    const general = await createChannel(owner, guildId, 'general', 'text');
    const sidebar = await connect(ada.cookies);
    const otherTab = await connect(ada.cookies);
    const stranger = await connect(outsider.cookies);
    const activity: ActivityEvent[] = [];
    const reads: ReadEvent[] = [];
    const strangerActivity: ActivityEvent[] = [];
    sidebar.on('channel.activity', (event: ActivityEvent) =>
      activity.push(event),
    );
    otherTab.on('channel.read', (event: ReadEvent) => reads.push(event));
    stranger.on('channel.activity', (event: ActivityEvent) =>
      strangerActivity.push(event),
    );

    try {
      expect(await subscribe(sidebar, guildId)).toEqual({ ok: true });
      expect(await subscribe(stranger, guildId)).toEqual({
        ok: false,
        message: 'Guild not found',
      });
      expect(await subscribe(sidebar, 'nope')).toMatchObject({ ok: false });

      const message = await send(owner, general, 'gg');
      await waitFor(() => activity.length === 1);
      expect(activity[0]).toEqual({
        guildId,
        channelId: general,
        messageId: message.body.id,
        createdAt: message.body.createdAt,
        authorId: owner.id,
      });

      await markRead(ada, general, message.body.id);
      await waitFor(() => reads.length === 1);
      expect(reads[0]).toEqual({
        guildId,
        channelId: general,
        lastReadAt: message.body.createdAt,
        lastReadMessageId: message.body.id,
      });
      // Reading the same message again sends nothing.
      await markRead(ada, general, message.body.id);
      await delay(150);
      expect(reads).toHaveLength(1);

      // Once removed from the guild, Ada's sockets stop hearing about it.
      await request(server)
        .delete(`/api/v1/guilds/${guildId}/members/${ada.id}`)
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .expect(204);
      await send(owner, general, 'after the kick');
      await delay(150);
      expect(activity).toHaveLength(1);
      expect(strangerActivity).toEqual([]);
    } finally {
      for (const socket of [sidebar, otherTab, stranger]) {
        socket.close();
      }
    }
  });

  it('counts from the new join time after leaving and rejoining', async () => {
    const owner = await register('owner');
    const ada = await register('ada');
    const guildId = await createGuild(owner, 'Rejoin');
    await join(owner, ada, guildId);
    const general = await createChannel(owner, guildId, 'general', 'text');
    const first = await send(owner, general, 'one');
    await markRead(ada, general, first.body.id);
    await request(server)
      .delete(`/api/v1/guilds/${guildId}/members/${ada.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(204);
    // Sent while Ada was away, then she comes back.
    await send(owner, general, 'two');
    await delay(5);
    await join(owner, ada, guildId);

    const state = await readState(ada, guildId);
    expect(unread(state, general)).toBe(false);
    expect(entry(state, general).lastReadMessageId).toBeNull();
  });

  async function readState(
    account: Account,
    guildId: string,
  ): Promise<ChannelReadState[]> {
    const response = await request(server)
      .get(`/api/v1/guilds/${guildId}/read-state`)
      .set('Cookie', account.cookies)
      .expect(200);
    return response.body.channels as ChannelReadState[];
  }

  function postRead(account: Account, channelId: string, messageId: string) {
    return request(server)
      .post(`/api/v1/channels/${channelId}/read`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send({ messageId });
  }

  async function markRead(
    account: Account,
    channelId: string,
    messageId: string,
  ): Promise<void> {
    await postRead(account, channelId, messageId).expect(204);
  }

  async function remove(account: Account, messageId: string): Promise<void> {
    await request(server)
      .delete(`/api/v1/messages/${messageId}`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .expect(204);
  }

  function subscribe(socket: Socket, guildId: string): Promise<Ack> {
    return new Promise((resolve) => {
      socket.emit('guild.subscribe', { guildId }, (ack: Ack) => resolve(ack));
    });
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

function entry(rows: ChannelReadState[], channelId: string): ChannelReadState {
  const row = rows.find((candidate) => candidate.channelId === channelId);
  if (!row) {
    throw new Error(`No read state for ${channelId}`);
  }
  return row;
}

/** The rule clients apply: the newest message comes after the marker. */
function unread(rows: ChannelReadState[], channelId: string): boolean {
  const row = entry(rows, channelId);
  if (!row.lastMessageAt || !row.lastMessageId) {
    return false;
  }
  const newest = Date.parse(row.lastMessageAt);
  const read = Date.parse(row.lastReadAt);
  if (newest !== read || row.lastReadMessageId === null) {
    return newest > read;
  }
  return row.lastMessageId > row.lastReadMessageId;
}
