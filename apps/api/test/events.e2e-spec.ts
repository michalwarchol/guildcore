import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import { Server } from 'node:http';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { CSRF_COOKIE } from '../src/modules/auth/session-token';
import { EventParticipant } from '../src/modules/events/event-participant.entity';
import { GuildEvent } from '../src/modules/events/event.entity';
import { Permission } from '../src/modules/guilds/permissions';
import { Role } from '../src/modules/guilds/role.entity';
import { User } from '../src/modules/users/user.entity';

const EMAIL_DOMAIN = '@events.e2e.michalwarchol.com';
const HOUR_MS = 60 * 60 * 1000;

describe('Channel events (e2e)', () => {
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

  it('creates, lists, joins, leaves, and removes an event with its message', async () => {
    const owner = await register('owner');
    const creator = await register('creator');
    const member = await register('member');
    const outsider = await register('outsider');
    const guildId = await createGuild(owner, 'Raid Guild');
    await join(owner, creator, guildId);
    await join(owner, member, guildId);
    const channelId = await createChannel(owner, guildId, 'raids', 'text');
    const voice = await createChannel(owner, guildId, 'lobby', 'voice');

    await request(server)
      .post(`/api/v1/channels/${channelId}/events`)
      .send(eventInput())
      .expect(401);
    await createEvent(outsider, channelId, eventInput(), 404);
    await createEvent(creator, voice, eventInput(), 404);

    const created = await createEvent(
      creator,
      channelId,
      eventInput({ name: '  Raid night  ', description: 'Bring potions' }),
    );
    const event = created.body.event;
    expect(event).toMatchObject({
      guildId,
      channelId,
      name: 'Raid night',
      description: 'Bring potions',
      durationMinutes: 90,
      maxSlots: 2,
      creator: { id: creator.id },
      participants: [{ id: creator.id }],
    });
    expect(event.creator.email).toBeUndefined();
    expect(created.body.message).toMatchObject({
      id: event.messageId,
      channelId,
      author: { id: creator.id },
      parts: [
        {
          type: 'event',
          eventId: event.id,
          name: 'Raid night',
          startsAt: event.startsAt,
          durationMinutes: 90,
          maxSlots: 2,
        },
      ],
    });
    expect(
      new Date(event.endsAt).getTime() - new Date(event.startsAt).getTime(),
    ).toBe(90 * 60 * 1000);

    const history = await request(server)
      .get(`/api/v1/channels/${channelId}/messages`)
      .set('Cookie', member.cookies)
      .expect(200);
    expect(history.body.messages[0].id).toBe(event.messageId);

    const listed = await request(server)
      .get(`/api/v1/guilds/${guildId}/events`)
      .set('Cookie', member.cookies)
      .expect(200);
    expect(listed.body.map((item: { id: string }) => item.id)).toEqual([
      event.id,
    ]);
    await request(server)
      .get(`/api/v1/guilds/${guildId}/events`)
      .set('Cookie', outsider.cookies)
      .expect(404);
    await request(server)
      .get(`/api/v1/events/${event.id}`)
      .set('Cookie', outsider.cookies)
      .expect(404);

    const joined = await participate(member, event.id, 'PUT', 200);
    expect(joined.body.participants.map((p: { id: string }) => p.id)).toEqual([
      creator.id,
      member.id,
    ]);
    await participate(member, event.id, 'PUT', 200);
    await participate(owner, event.id, 'PUT', 409);
    await participate(outsider, event.id, 'PUT', 404);

    const left = await participate(member, event.id, 'DELETE', 200);
    expect(left.body.participants).toHaveLength(1);
    await participate(member, event.id, 'DELETE', 200);
    await participate(owner, event.id, 'PUT', 200);

    await request(server)
      .patch(`/api/v1/messages/${event.messageId}`)
      .set('Origin', origin)
      .set('Cookie', creator.cookies)
      .set('X-CSRF-Token', creator.csrf)
      .send({ parts: [{ type: 'text', text: 'hijack' }] })
      .expect(409);
    await request(server)
      .delete(`/api/v1/messages/${event.messageId}`)
      .set('Origin', origin)
      .set('Cookie', creator.cookies)
      .set('X-CSRF-Token', creator.csrf)
      .expect(409);

    await removeEvent(member, event.id, 403);
    await removeEvent(outsider, event.id, 404);
    await removeEvent(creator, event.id, 204);
    await removeEvent(creator, event.id, 404);

    const after = await request(server)
      .get(`/api/v1/channels/${channelId}/messages`)
      .set('Cookie', member.cookies)
      .expect(200);
    expect(
      after.body.messages.find(
        (message: { id: string }) => message.id === event.messageId,
      ),
    ).toMatchObject({ parts: [], deletedAt: expect.any(String) });
    expect(
      await app
        .get(DataSource)
        .getRepository(EventParticipant)
        .count({ where: { eventId: event.id } }),
    ).toBe(0);
  });

  it('updates an event and its message, and resets the sign-ups', async () => {
    const owner = await register('updowner');
    const creator = await register('updcreator');
    const member = await register('updmember');
    const outsider = await register('updout');
    const guildId = await createGuild(owner, 'Update Guild');
    await join(owner, creator, guildId);
    await join(owner, member, guildId);
    const channelId = await createChannel(owner, guildId, 'raids', 'text');
    const created = await createEvent(
      creator,
      channelId,
      eventInput({ description: 'Bring potions' }),
    );
    const event = created.body.event;
    const eventId = event.id as string;
    await participate(member, eventId, 'PUT', 200);

    await request(server)
      .patch(`/api/v1/events/${eventId}`)
      .send({ name: 'Nope' })
      .expect(401);
    await updateEvent(member, eventId, { name: 'Nope' }, 403);
    await updateEvent(outsider, eventId, { name: 'Nope' }, 404);
    await updateEvent(creator, randomUUID(), { name: 'Nope' }, 404);
    const invalid = [
      { name: '   ' },
      { startsAt: new Date(Date.now() - HOUR_MS).toISOString() },
      { durationMinutes: 10 },
      { maxSlots: 101 },
      { clientMessageId: randomUUID() },
      { creatorId: member.id },
    ];
    for (const body of invalid) {
      await updateEvent(creator, eventId, body, 400);
    }

    // Saving the same values is not an update: the member keeps the place.
    const same = await updateEvent(creator, eventId, { name: event.name }, 200);
    expect(same.body.message).toBeNull();
    expect(participantIds(same.body.event)).toEqual([creator.id, member.id]);

    const startsAt = new Date(Date.now() + 48 * HOUR_MS).toISOString();
    const updated = await updateEvent(
      creator,
      eventId,
      { name: '  Boss night ', startsAt, durationMinutes: 60, maxSlots: 3 },
      200,
    );
    expect(updated.body.event).toMatchObject({
      id: eventId,
      name: 'Boss night',
      description: 'Bring potions',
      startsAt,
      endsAt: new Date(new Date(startsAt).getTime() + HOUR_MS).toISOString(),
      durationMinutes: 60,
      maxSlots: 3,
    });
    expect(participantIds(updated.body.event)).toEqual([creator.id]);

    const history = await request(server)
      .get(`/api/v1/channels/${channelId}/messages`)
      .set('Cookie', member.cookies)
      .expect(200);
    expect(history.body.messages).toHaveLength(1);
    expect(history.body.messages[0]).toMatchObject({
      id: event.messageId,
      author: { id: creator.id },
      editedAt: expect.any(String),
      parts: [
        {
          type: 'event',
          eventId,
          name: 'Boss night',
          description: 'Bring potions',
          startsAt,
          durationMinutes: 60,
          maxSlots: 3,
        },
      ],
    });

    // An administrator's change keeps the creator, not the administrator.
    await participate(member, eventId, 'PUT', 200);
    await participate(owner, eventId, 'PUT', 200);
    const moderated = await updateEvent(owner, eventId, { maxSlots: 1 }, 200);
    expect(participantIds(moderated.body.event)).toEqual([creator.id]);

    await app
      .get(DataSource)
      .query(
        `UPDATE events SET starts_at = now() - interval '1 minute' WHERE id = $1`,
        [eventId],
      );
    await updateEvent(creator, eventId, { name: 'Too late' }, 409);
  });

  it('lets a guild manager or administrator remove any event', async () => {
    const owner = await register('modowner');
    const creator = await register('modcreator');
    const manager = await register('modmanager');
    const guildId = await createGuild(owner, 'Mod Guild');
    await join(owner, creator, guildId);
    const channelId = await createChannel(owner, guildId, 'raids', 'text');

    const first = await createEvent(creator, channelId, eventInput());
    await removeEvent(owner, first.body.event.id as string, 204);

    const second = await createEvent(creator, channelId, eventInput());
    await join(owner, manager, guildId);
    await removeEvent(manager, second.body.event.id as string, 403);
    await app
      .get(DataSource)
      .getRepository(Role)
      .update(
        { guildId, isDefault: true },
        {
          permissions:
            Permission.VIEW_CHANNEL |
            Permission.SEND_MESSAGES |
            Permission.MANAGE_GUILD,
        },
      );
    await removeEvent(manager, second.body.event.id as string, 204);
  });

  it('validates input and replays a retried clientMessageId', async () => {
    const owner = await register('valowner');
    const guildId = await createGuild(owner, 'Validation Guild');
    const channelId = await createChannel(owner, guildId, 'raids', 'text');
    const other = await createChannel(owner, guildId, 'other', 'text');

    const invalid = [
      eventInput({ startsAt: new Date(Date.now() - HOUR_MS).toISOString() }),
      eventInput({ startsAt: 'tomorrow' }),
      eventInput({ name: '   ' }),
      eventInput({ name: 'a'.repeat(101) }),
      eventInput({ description: 'a'.repeat(1001) }),
      eventInput({ durationMinutes: 10 }),
      eventInput({ durationMinutes: 1441 }),
      eventInput({ maxSlots: 0 }),
      eventInput({ maxSlots: 101 }),
      eventInput({ maxSlots: 2.5 }),
    ];
    for (const body of invalid) {
      await createEvent(owner, channelId, body, 400);
    }

    const clientMessageId = randomUUID();
    const first = await createEvent(
      owner,
      channelId,
      eventInput({ clientMessageId }),
    );
    const replay = await createEvent(
      owner,
      channelId,
      eventInput({ clientMessageId }),
      200,
    );
    expect(replay.body.event.id).toBe(first.body.event.id);
    expect(replay.body.message.id).toBe(first.body.message.id);
    await createEvent(owner, other, eventInput({ clientMessageId }), 409);
    expect(
      await app
        .get(DataSource)
        .getRepository(GuildEvent)
        .count({ where: { guildId } }),
    ).toBe(1);
  });

  it('hides ended events from the list and refuses to join them', async () => {
    const owner = await register('endowner');
    const member = await register('endmember');
    const guildId = await createGuild(owner, 'Ended Guild');
    await join(owner, member, guildId);
    const channelId = await createChannel(owner, guildId, 'raids', 'text');
    const created = await createEvent(owner, channelId, eventInput());
    const eventId = created.body.event.id as string;

    await app
      .get(DataSource)
      .query(
        `UPDATE events SET starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour' WHERE id = $1`,
        [eventId],
      );

    const listed = await request(server)
      .get(`/api/v1/guilds/${guildId}/events`)
      .set('Cookie', member.cookies)
      .expect(200);
    expect(listed.body).toEqual([]);
    await request(server)
      .get(`/api/v1/events/${eventId}`)
      .set('Cookie', member.cookies)
      .expect(200);
    await participate(member, eventId, 'PUT', 409);
    await participate(owner, eventId, 'DELETE', 409);
  });

  it('fans event changes out to guild subscribers only', async () => {
    const owner = await register('sockowner');
    const member = await register('sockmember');
    const outsider = await register('sockout');
    const guildId = await createGuild(owner, 'Socket Guild');
    await join(owner, member, guildId);
    const channelId = await createChannel(owner, guildId, 'raids', 'text');

    const memberSocket = await connect(member.cookies);
    const outsiderSocket = await connect(outsider.cookies);
    const seen: { name: string; body: { id: string } }[] = [];
    const leaked: unknown[] = [];
    for (const name of ['event.created', 'event.updated', 'event.deleted']) {
      memberSocket.on(name, (body: { id: string }) =>
        seen.push({ name, body }),
      );
      outsiderSocket.on(name, (body) => leaked.push(body));
    }

    try {
      expect(
        await emitAck(memberSocket, 'guild.subscribe', { guildId }),
      ).toEqual({ ok: true });
      expect(
        await emitAck(outsiderSocket, 'guild.subscribe', { guildId }),
      ).toEqual({ ok: false, message: 'Guild not found' });
      expect(
        await emitAck(memberSocket, 'guild.subscribe', { guildId: 'nope' }),
      ).toEqual({ ok: false, message: 'guildId must be a UUID' });

      const created = await createEvent(owner, channelId, eventInput());
      const eventId = created.body.event.id as string;
      await waitFor(() => seen.length === 1);
      await participate(member, eventId, 'PUT', 200);
      await waitFor(() => seen.length === 2);
      expect(
        await emitAck(memberSocket, 'channel.subscribe', { channelId }),
      ).toEqual({ ok: true });
      const edited: { id: string }[] = [];
      memberSocket.on('message.updated', (body: { id: string }) =>
        edited.push(body),
      );
      await updateEvent(owner, eventId, { name: 'Boss night' }, 200);
      await waitFor(() => seen.length === 3 && edited.length === 1);
      expect(seen[2].body).toMatchObject({
        name: 'Boss night',
        participants: [{ id: owner.id }],
      });
      expect(edited[0].id).toBe(created.body.message.id);
      await removeEvent(owner, eventId, 204);
      await waitFor(() => seen.length === 4);

      expect(seen.map((item) => item.name)).toEqual([
        'event.created',
        'event.updated',
        'event.updated',
        'event.deleted',
      ]);
      expect(seen.every((item) => item.body.id === eventId)).toBe(true);
      await delay(100);
      expect(leaked).toHaveLength(0);

      expect(
        await emitAck(memberSocket, 'guild.unsubscribe', { guildId }),
      ).toEqual({ ok: true });
    } finally {
      memberSocket.close();
      outsiderSocket.close();
    }
  });

  function eventInput(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      name: 'Raid night',
      startsAt: new Date(Date.now() + 24 * HOUR_MS).toISOString(),
      durationMinutes: 90,
      maxSlots: 2,
      ...overrides,
    };
  }

  function createEvent(
    account: Account,
    channelId: string,
    body: Record<string, unknown>,
    status = 201,
  ): Promise<request.Response> {
    return request(server)
      .post(`/api/v1/channels/${channelId}/events`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send(body)
      .expect(status);
  }

  function participate(
    account: Account,
    eventId: string,
    method: 'PUT' | 'DELETE',
    status: number,
  ): Promise<request.Response> {
    const path = `/api/v1/events/${eventId}/participants/me`;
    const call =
      method === 'PUT'
        ? request(server).put(path)
        : request(server).delete(path);
    return call
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .expect(status);
  }

  function updateEvent(
    account: Account,
    eventId: string,
    body: Record<string, unknown>,
    status: number,
  ): Promise<request.Response> {
    return request(server)
      .patch(`/api/v1/events/${eventId}`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
      .send(body)
      .expect(status);
  }

  function removeEvent(
    account: Account,
    eventId: string,
    status: number,
  ): Promise<request.Response> {
    return request(server)
      .delete(`/api/v1/events/${eventId}`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf)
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

function participantIds(event: { participants: { id: string }[] }): string[] {
  return event.participants.map((participant) => participant.id);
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
