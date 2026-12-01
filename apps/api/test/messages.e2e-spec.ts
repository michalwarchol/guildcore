import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import { Server } from 'node:http';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { DataSource, Like } from 'typeorm';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { CSRF_COOKIE } from '../src/modules/auth/session-token';
import { Role } from '../src/modules/guilds/role.entity';
import { Permission } from '../src/modules/guilds/permissions';
import { Message } from '../src/modules/messages/message.entity';
import { User } from '../src/modules/users/user.entity';

const EMAIL_DOMAIN = '@messages.e2e.michalwarchol.com';

describe('Text messages (e2e)', () => {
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
    await app
      .get(DataSource)
      .getRepository(User)
      .delete({ email: Like(`%${EMAIL_DOMAIN}`) });
    await app.close();
  });

  it('stores, pages, edits, and removes text messages', async () => {
    const owner = await register('owner');
    const author = await register('author');
    const other = await register('other');
    const outsider = await register('outsider');
    const guildId = await createGuild(owner, 'Raid Night');
    await join(owner, author, guildId);
    await join(owner, other, guildId);
    const general = await createChannel(owner, guildId, 'general', 'text');
    const otherChannel = await createChannel(
      owner,
      guildId,
      'spoilers',
      'text',
    );
    const voice = await createChannel(owner, guildId, 'lobby', 'voice');

    await request(server)
      .get(`/api/v1/channels/${general}/messages`)
      .expect(401);
    await request(server)
      .get(`/api/v1/channels/${general}/messages`)
      .set('Cookie', outsider.cookies)
      .expect(404);
    await request(server)
      .post(`/api/v1/channels/${voice}/messages`)
      .set('Origin', origin)
      .set('Cookie', author.cookies)
      .set('X-CSRF-Token', author.csrf)
      .send({ parts: [{ type: 'text', text: 'nope' }] })
      .expect(404);
    await request(server)
      .get(`/api/v1/channels/${randomUUID()}/messages`)
      .set('Cookie', author.cookies)
      .expect(404);

    const script = '<script>alert(1)</script>';
    const created = await send(author, general, script);
    expect(created.body).toMatchObject({
      channelId: general,
      kind: 'user',
      parts: [{ type: 'text', text: script }],
      editedAt: null,
      deletedAt: null,
      clientMessageId: null,
    });
    expect(created.body.author).toEqual({
      id: author.id,
      username: expect.any(String),
      displayName: expect.any(String),
      avatarUrl: null,
    });
    expect(created.body.author.email).toBeUndefined();
    expect(created.body.createdAt).toEqual(expect.any(String));

    const clientMessageId = randomUUID();
    const first = await send(
      author,
      general,
      'Anyone playing tonight?',
      clientMessageId,
    );
    const replay = await send(
      author,
      general,
      'Anyone playing tonight?',
      clientMessageId,
      200,
    );
    expect(replay.body.id).toBe(first.body.id);
    await send(author, otherChannel, 'same id', clientMessageId, 409);
    const stored = await app
      .get(DataSource)
      .getRepository(Message)
      .count({
        where: { authorId: author.id, clientMessageId },
      });
    expect(stored).toBe(1);

    await send(author, general, '', undefined, 400);
    await send(author, general, '   ', undefined, 400);
    await send(author, general, 'a'.repeat(2001), undefined, 400);
    await request(server)
      .post(`/api/v1/channels/${general}/messages`)
      .set('Origin', origin)
      .set('Cookie', author.cookies)
      .set('X-CSRF-Token', author.csrf)
      .send({ parts: [{ type: 'image', text: 'later' }] })
      .expect(400);

    const edited = await request(server)
      .patch(`/api/v1/messages/${first.body.id}`)
      .set('Origin', origin)
      .set('Cookie', author.cookies)
      .set('X-CSRF-Token', author.csrf)
      .send({ parts: [{ type: 'text', text: 'Starting at nine' }] })
      .expect(200);
    expect(edited.body.parts).toEqual([
      { type: 'text', text: 'Starting at nine' },
    ]);
    expect(edited.body.editedAt).toEqual(expect.any(String));

    await request(server)
      .patch(`/api/v1/messages/${first.body.id}`)
      .set('Origin', origin)
      .set('Cookie', other.cookies)
      .set('X-CSRF-Token', other.csrf)
      .send({ parts: [{ type: 'text', text: 'no' }] })
      .expect(403);
    await request(server)
      .delete(`/api/v1/messages/${first.body.id}`)
      .set('Origin', origin)
      .set('Cookie', other.cookies)
      .set('X-CSRF-Token', other.csrf)
      .expect(403);

    await request(server)
      .delete(`/api/v1/messages/${first.body.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(204);
    await request(server)
      .delete(`/api/v1/messages/${first.body.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(204);
    await request(server)
      .patch(`/api/v1/messages/${first.body.id}`)
      .set('Origin', origin)
      .set('Cookie', author.cookies)
      .set('X-CSRF-Token', author.csrf)
      .send({ parts: [{ type: 'text', text: 'too late' }] })
      .expect(409);

    const history = await request(server)
      .get(`/api/v1/channels/${general}/messages`)
      .set('Cookie', author.cookies)
      .expect(200);
    const tombstone = history.body.messages.find(
      (message: { id: string }) => message.id === first.body.id,
    );
    expect(tombstone).toMatchObject({
      parts: [],
      deletedAt: expect.any(String),
    });

    await pageEqualTimestamps(owner, author, guildId);

    const removable = await send(author, general, 'still mine');
    await app
      .get(DataSource)
      .getRepository(Role)
      .update(
        { guildId, isDefault: true },
        { permissions: Permission.VIEW_CHANNEL },
      );
    await send(author, general, 'blocked', undefined, 403);
    await request(server)
      .patch(`/api/v1/messages/${removable.body.id}`)
      .set('Origin', origin)
      .set('Cookie', author.cookies)
      .set('X-CSRF-Token', author.csrf)
      .send({ parts: [{ type: 'text', text: 'still editing' }] })
      .expect(403);
    await request(server)
      .get(`/api/v1/channels/${general}/messages`)
      .set('Cookie', author.cookies)
      .expect(200);
    await request(server)
      .delete(`/api/v1/messages/${removable.body.id}`)
      .set('Origin', origin)
      .set('Cookie', author.cookies)
      .set('X-CSRF-Token', author.csrf)
      .expect(204);

    const docs = await request(server).get('/api/docs-json').expect(200);
    expect(
      docs.body.paths['/api/v1/channels/{channelId}/messages'],
    ).toBeDefined();
    expect(docs.body.paths['/api/v1/messages/{messageId}']).toBeDefined();
  });

  it('fans created, updated, and deleted messages out to channel subscribers', async () => {
    const owner = await register('sockowner');
    const member = await register('sockmember');
    const outsider = await register('sockout');
    const guildId = await createGuild(owner, 'Socket Guild');
    await join(owner, member, guildId);
    const channelId = await createChannel(owner, guildId, 'general', 'text');

    const ownerSocket = await connect(owner.cookies);
    const memberSocket = await connect(member.cookies);
    const outsiderSocket = await connect(outsider.cookies);
    const created: unknown[] = [];
    const updated: unknown[] = [];
    const deleted: unknown[] = [];
    const leaked: unknown[] = [];
    ownerSocket.on('message.created', (event) => created.push(event));
    memberSocket.on('message.created', (event) => created.push(event));
    ownerSocket.on('message.updated', (event) => updated.push(event));
    memberSocket.on('message.updated', (event) => updated.push(event));
    ownerSocket.on('message.deleted', (event) => deleted.push(event));
    memberSocket.on('message.deleted', (event) => deleted.push(event));
    outsiderSocket.on('message.created', (event) => leaked.push(event));

    try {
      expect(await subscribe(ownerSocket, channelId)).toEqual({ ok: true });
      expect(await subscribe(memberSocket, channelId)).toEqual({ ok: true });
      expect(await subscribe(outsiderSocket, channelId)).toEqual({
        ok: false,
        message: 'Channel not found',
      });

      const clientMessageId = randomUUID();
      const sent = await send(member, channelId, 'live', clientMessageId);
      await waitFor(() => created.length === 2);
      await send(member, channelId, 'live', clientMessageId, 200);
      await delay(100);
      expect(created).toHaveLength(2);
      expect(leaked).toHaveLength(0);
      expect(created[0]).toMatchObject({
        id: sent.body.id,
        parts: [{ type: 'text', text: 'live' }],
      });

      await request(server)
        .patch(`/api/v1/messages/${sent.body.id}`)
        .set('Origin', origin)
        .set('Cookie', member.cookies)
        .set('X-CSRF-Token', member.csrf)
        .send({ parts: [{ type: 'text', text: 'edited live' }] })
        .expect(200);
      await waitFor(() => updated.length === 2);

      await request(server)
        .delete(`/api/v1/messages/${sent.body.id}`)
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .expect(204);
      await waitFor(() => deleted.length === 2);
      expect(deleted[0]).toMatchObject({
        id: sent.body.id,
        parts: [],
        deletedAt: expect.any(String),
      });

      await request(server)
        .delete(`/api/v1/messages/${sent.body.id}`)
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .expect(204);
      await delay(100);
      expect(deleted).toHaveLength(2);

      expect(await unsubscribe(memberSocket, channelId)).toEqual({ ok: true });
    } finally {
      ownerSocket.close();
      memberSocket.close();
      outsiderSocket.close();
    }
  });

  async function pageEqualTimestamps(
    owner: Account,
    author: Account,
    guildId: string,
  ): Promise<void> {
    const channelId = await createChannel(owner, guildId, 'history', 'text');
    await send(author, channelId, 'one');
    await send(author, channelId, 'two');
    await send(author, channelId, 'three');
    await app
      .get(DataSource)
      .query(`UPDATE messages SET created_at = $1 WHERE channel_id = $2`, [
        '2026-01-01T00:00:00.000Z',
        channelId,
      ]);
    const expected = await app
      .get(DataSource)
      .getRepository(Message)
      .find({
        where: { channelId },
        order: { createdAt: 'DESC', id: 'DESC' },
      });

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page += 1) {
      const response = await request(server)
        .get(`/api/v1/channels/${channelId}/messages`)
        .query({ limit: 1, cursor })
        .set('Cookie', author.cookies)
        .expect(200);
      expect(response.body.messages).toHaveLength(1);
      seen.push(response.body.messages[0].id as string);
      cursor = response.body.nextCursor ?? undefined;
      if (!cursor) {
        break;
      }
    }
    expect(seen).toEqual(expected.map((message) => message.id));
    expect(new Set(seen).size).toBe(seen.length);

    await request(server)
      .get(`/api/v1/channels/${channelId}/messages`)
      .query({ cursor: 'not-a-cursor' })
      .set('Cookie', author.cookies)
      .expect(400);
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

function subscribe(socket: Socket, channelId: string): Promise<unknown> {
  return emitAck(socket, 'channel.subscribe', { channelId });
}

function unsubscribe(socket: Socket, channelId: string): Promise<unknown> {
  return emitAck(socket, 'channel.unsubscribe', { channelId });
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
