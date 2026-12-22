import './voice-env';
import { INestApplication, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AccessToken } from 'livekit-server-sdk';
import { createHash } from 'node:crypto';
import { Server } from 'node:http';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { CSRF_COOKIE } from '../src/modules/auth/session-token';
import { Role } from '../src/modules/guilds/role.entity';
import { Permission } from '../src/modules/guilds/permissions';
import { User } from '../src/modules/users/user.entity';
import {
  type MediaParticipant,
  VoiceMediaClient,
} from '../src/modules/voice/voice-media.client';
import { VoiceSettings } from '../src/modules/voice/voice-settings.entity';
import type { VoiceParticipantsEvent } from '../src/modules/voice/voice.dto';
import { VoiceService } from '../src/modules/voice/voice.service';

const EMAIL_DOMAIN = '@voice.e2e.michalwarchol.com';

/** LiveKit's rooms in memory; tokens and webhook signatures stay real. */
@Injectable()
class FakeVoiceMediaClient extends VoiceMediaClient {
  readonly open = new Map<string, Map<string, MediaParticipant>>();
  configured = true;
  down = false;

  constructor(config: ConfigService) {
    super(config);
  }

  override publicUrl(): string | null {
    return this.configured ? super.publicUrl() : null;
  }

  enter(channelId: string, userId: string): void {
    const room = this.open.get(channelId) ?? new Map();
    room.set(userId, { userId, joinedAt: new Date(), connected: true });
    this.open.set(channelId, room);
  }

  has(channelId: string, userId: string): boolean {
    return this.open.get(channelId)?.has(userId) ?? false;
  }

  override async activeChannelIds(): Promise<string[]> {
    this.assertUp();
    return [...this.open.keys()];
  }

  override async participants(channelId: string): Promise<MediaParticipant[]> {
    this.assertUp();
    return [...(this.open.get(channelId)?.values() ?? [])];
  }

  override async removeParticipant(
    channelId: string,
    userId: string,
  ): Promise<void> {
    this.assertUp();
    this.open.get(channelId)?.delete(userId);
  }

  override async closeRoom(channelId: string): Promise<void> {
    this.assertUp();
    this.open.delete(channelId);
  }

  private assertUp(): void {
    if (this.down) {
      throw new Error('LiveKit is down');
    }
  }
}

describe('Voice (e2e)', () => {
  let app: INestApplication<App>;
  let origin: string;
  let server: Server;
  let media: FakeVoiceMediaClient;
  const sockets: Socket[] = [];

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(VoiceMediaClient)
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService) => new FakeVoiceMediaClient(config),
      })
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    media = app.get<FakeVoiceMediaClient>(VoiceMediaClient);
    origin = new URL(app.get(ConfigService).getOrThrow<string>('webUrl'))
      .origin;
    await app.listen(0);
    server = app.getHttpServer() as Server;
  });

  afterEach(() => {
    media.configured = true;
    media.down = false;
    for (const socket of sockets.splice(0)) {
      socket.close();
    }
  });

  afterAll(async () => {
    media.open.clear();
    await app.get(VoiceService).sweep();
    await app
      .get(DataSource)
      .getRepository(User)
      .delete({ email: Like(`%${EMAIL_DOMAIN}`) });
    await app.close();
  });

  it('gives members a token for the channel and nobody else', async () => {
    const { owner, member, guildId, voiceId } = await guildWithVoice();
    const outsider = await register('outsider');
    const textId = await createChannel(owner, guildId, 'text');

    const joined = await join(member, voiceId).expect(200);
    expect(joined.body).toEqual({
      url: 'ws://livekit.test',
      token: expect.any(String),
      canSpeak: true,
      settings: { inputMode: 'voice_activity', voiceKey: null },
    });
    const claims = JSON.parse(
      Buffer.from(joined.body.token.split('.')[1], 'base64url').toString(),
    );
    expect(claims.sub).toBe(member.id);
    expect(claims.video.room).toBe(`voice:${voiceId}`);

    await request(server)
      .post(`/api/v1/voice/channels/${voiceId}/join`)
      .set('Origin', origin)
      .expect(401);
    await request(server)
      .post(`/api/v1/voice/channels/${voiceId}/join`)
      .set('Origin', origin)
      .set('Cookie', member.cookies)
      .expect(403);
    await join(outsider, voiceId).expect(404);
    await join(member, textId).expect(404);
    await join(member, 'not-a-uuid').expect(400);

    media.configured = false;
    await join(member, voiceId).expect(503);
  });

  it('refuses members without the connect permission, also mid-call', async () => {
    const { member, guildId, voiceId } = await guildWithVoice();
    await enter(member, voiceId);
    await waitForRoster(member, guildId, voiceId, [member.id]);

    await app
      .get(DataSource)
      .getRepository(Role)
      .update(
        { guildId, isDefault: true },
        { permissions: Permission.VIEW_CHANNEL | Permission.SEND_MESSAGES },
      );

    await join(member, voiceId).expect(403);
    await app.get(VoiceService).sweep();
    expect(media.has(voiceId, member.id)).toBe(false);
    expect(await roster(member, guildId, voiceId)).toEqual([]);
  });

  it('tells the guild, and only the guild, who is in a channel', async () => {
    const { owner, member, guildId, voiceId } = await guildWithVoice();
    const outsider = await register('stranger');
    const otherGuildId = await createGuild(outsider, 'Other Guild');
    const heard = await listen(owner, guildId);
    const overheard = await listen(outsider, otherGuildId);

    await enter(member, voiceId);
    await waitFor(() => heard.length === 1);
    expect(heard[0]).toEqual({
      guildId,
      channelId: voiceId,
      participants: [{ userId: member.id, joinedAt: expect.any(String) }],
    });
    expect(await roster(owner, guildId, voiceId)).toEqual([member.id]);
    await request(server)
      .get(`/api/v1/guilds/${guildId}/voice`)
      .set('Cookie', outsider.cookies)
      .expect(404);

    media.open.get(voiceId)?.delete(member.id);
    await webhook('participant_left', voiceId).expect(204);
    await waitFor(() => heard.length === 2);
    expect(heard[1].participants).toEqual([]);
    expect(overheard).toEqual([]);
  });

  it('rejects webhooks LiveKit did not sign', async () => {
    const { voiceId } = await guildWithVoice();
    const body = webhookBody('participant_joined', voiceId);

    await postWebhook(body, await sign(body, 'wrong')).expect(401);
    await postWebhook(body, await sign('something else')).expect(401);
    await postWebhook(body, '').expect(401);
    await request(server)
      .post('/api/v1/voice/livekit/webhook')
      .set('Content-Type', 'application/json')
      .set('Authorization', await sign(body))
      .send(body)
      .expect(401);
  });

  it('keeps a user in one channel at a time', async () => {
    const { owner, member, guildId, voiceId } = await guildWithVoice();
    const secondId = await createChannel(owner, guildId, 'voice');
    await enter(member, voiceId);
    await waitForRoster(owner, guildId, voiceId, [member.id]);

    await enter(member, secondId);
    await waitForRoster(owner, guildId, secondId, [member.id]);
    await waitForRoster(owner, guildId, voiceId, []);
    expect(media.has(voiceId, member.id)).toBe(false);

    // The token of the first channel is still valid for LiveKit.
    media.enter(voiceId, member.id);
    await webhook('participant_joined', voiceId).expect(204);
    await waitFor(() => !media.has(voiceId, member.id));
    expect(await roster(owner, guildId, secondId)).toEqual([member.id]);
  });

  it('ends the call of a removed member, also with their old token', async () => {
    const { owner, member, guildId, voiceId } = await guildWithVoice();
    await enter(member, voiceId);
    await waitForRoster(owner, guildId, voiceId, [member.id]);

    await send(
      owner,
      'delete',
      `guilds/${guildId}/members/${member.id}`,
    ).expect(204);
    await waitFor(() => !media.has(voiceId, member.id));
    await waitForRoster(owner, guildId, voiceId, []);

    media.enter(voiceId, member.id);
    await webhook('participant_joined', voiceId).expect(204);
    await waitFor(() => !media.has(voiceId, member.id));
    await join(member, voiceId).expect(404);
  });

  it('removes a member while LiveKit is down and catches up later', async () => {
    const { owner, member, guildId, voiceId } = await guildWithVoice();
    await enter(member, voiceId);
    await waitForRoster(owner, guildId, voiceId, [member.id]);

    media.down = true;
    await send(
      owner,
      'delete',
      `guilds/${guildId}/members/${member.id}`,
    ).expect(204);
    await delay(100);
    expect(media.has(voiceId, member.id)).toBe(true);

    media.down = false;
    await app.get(VoiceService).sweep();
    expect(media.has(voiceId, member.id)).toBe(false);
  });

  it('closes rooms with their channel or guild', async () => {
    const { owner, member, guildId, voiceId } = await guildWithVoice();
    const secondId = await createChannel(owner, guildId, 'voice');
    await enter(member, voiceId);
    await enter(owner, secondId);
    await waitForRoster(owner, guildId, voiceId, [member.id]);
    await waitForRoster(owner, guildId, secondId, [owner.id]);

    await send(owner, 'delete', `channels/${voiceId}`).expect(204);
    await waitFor(() => !media.open.has(voiceId));
    await waitForRoster(owner, guildId, voiceId, []);

    await send(owner, 'delete', `guilds/${guildId}`).expect(204);
    await waitFor(() => !media.open.has(secondId));
  });

  it('ends a call with the session that started it', async () => {
    const { owner, member, guildId, voiceId } = await guildWithVoice();
    const phone = await login(member);

    await enter(member, voiceId);
    await waitForRoster(owner, guildId, voiceId, [member.id]);
    await send(phone, 'post', 'auth/logout').expect(204);
    await delay(100);
    expect(media.has(voiceId, member.id)).toBe(true);

    await send(member, 'post', 'auth/logout').expect(204);
    await waitFor(() => !media.has(voiceId, member.id));
  });

  it('lets moderators disconnect members, who may come back', async () => {
    const { owner, member, guildId, voiceId } = await guildWithVoice();
    await enter(owner, voiceId);
    await enter(member, voiceId);
    await waitForRoster(owner, guildId, voiceId, [owner.id, member.id]);
    const participants = `voice/channels/${voiceId}/participants`;

    await send(member, 'delete', `${participants}/${owner.id}`).expect(403);
    await send(owner, 'delete', `${participants}/${owner.id}`).expect(403);
    await send(owner, 'delete', `${participants}/${member.id}`).expect(204);
    await waitFor(() => !media.has(voiceId, member.id));
    await waitForRoster(owner, guildId, voiceId, [owner.id]);
    await send(owner, 'delete', `${participants}/${member.id}`).expect(404);

    await enter(member, voiceId);
    await waitForRoster(owner, guildId, voiceId, [owner.id, member.id]);
  });

  describe('settings', () => {
    const pushToTalk = { inputMode: 'push_to_talk', voiceKey: 'KeyV' };

    function saveSettings(account: Account, body: object): request.Test {
      return request(server)
        .put('/api/v1/voice/settings')
        .set('Origin', origin)
        .set('Cookie', account.cookies)
        .set('X-CSRF-Token', account.csrf)
        .send(body);
    }

    async function settingsOf(account: Account): Promise<unknown> {
      const response = await request(server)
        .get('/api/v1/voice/settings')
        .set('Cookie', account.cookies)
        .expect(200);
      return response.body;
    }

    it('keeps them per user and sends them with a join', async () => {
      const { owner, member, voiceId } = await guildWithVoice();
      const defaults = { inputMode: 'voice_activity', voiceKey: null };
      expect(await settingsOf(member)).toEqual(defaults);

      const saved = await saveSettings(member, pushToTalk).expect(200);
      expect(saved.body).toEqual(pushToTalk);
      expect(await settingsOf(member)).toEqual(pushToTalk);
      expect(await settingsOf(owner)).toEqual(defaults);
      const joined = await join(member, voiceId).expect(200);
      expect(joined.body.settings).toEqual(pushToTalk);

      const noKey = { inputMode: 'push_to_talk', voiceKey: null };
      await saveSettings(member, noKey).expect(200);
      expect(await settingsOf(member)).toEqual(noKey);
    });

    it('rejects invalid input and unauthenticated or forged requests', async () => {
      const member = await register('settings');
      for (const body of [
        {},
        { inputMode: 'push_to_talk' },
        { inputMode: 'open', voiceKey: null },
        { inputMode: 'push_to_talk', voiceKey: '' },
        { inputMode: 'push_to_talk', voiceKey: 'Key V' },
        { inputMode: 'push_to_talk', voiceKey: 'K'.repeat(33) },
        { inputMode: 'push_to_talk', voiceKey: 5 },
      ]) {
        await saveSettings(member, body).expect(400);
      }
      await request(server).get('/api/v1/voice/settings').expect(401);
      await request(server)
        .put('/api/v1/voice/settings')
        .set('Origin', origin)
        .send(pushToTalk)
        .expect(401);
      await request(server)
        .put('/api/v1/voice/settings')
        .set('Origin', origin)
        .set('Cookie', member.cookies)
        .send(pushToTalk)
        .expect(403);
    });

    it('go away with the user', async () => {
      const member = await register('leaver');
      await saveSettings(member, pushToTalk).expect(200);
      const database = app.get(DataSource);
      await database.getRepository(User).delete({ id: member.id });
      expect(
        await database
          .getRepository(VoiceSettings)
          .countBy({ userId: member.id }),
      ).toBe(0);
    });
  });

  async function guildWithVoice(): Promise<{
    owner: Account;
    member: Account;
    guildId: string;
    voiceId: string;
  }> {
    const owner = await register('owner');
    const member = await register('member');
    const guildId = await createGuild(owner, 'Voice Guild');
    await joinGuild(owner, member, guildId);
    const voiceId = await createChannel(owner, guildId, 'voice');
    return { owner, member, guildId, voiceId };
  }

  async function createChannel(
    owner: Account,
    guildId: string,
    type: 'text' | 'voice',
  ): Promise<string> {
    const response = await send(owner, 'post', `guilds/${guildId}/channels`)
      .send({ name: `${type} channel`, type, emoji: '🎧' })
      .expect(201);
    return response.body.id as string;
  }

  function send(
    account: Account,
    method: 'post' | 'delete',
    path: string,
  ): request.Test {
    return request(server)
      [method](`/api/v1/${path}`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf);
  }

  function join(account: Account, channelId: string): request.Test {
    return send(account, 'post', `voice/channels/${channelId}/join`);
  }

  /** Joins as a client would: a token, a connection, then LiveKit's webhook. */
  async function enter(account: Account, channelId: string): Promise<void> {
    await join(account, channelId).expect(200);
    media.enter(channelId, account.id);
    await webhook('participant_joined', channelId).expect(204);
  }

  function webhookBody(event: string, channelId: string): string {
    return JSON.stringify({ event, room: { name: `voice:${channelId}` } });
  }

  async function sign(body: string, secret = 'secret'): Promise<string> {
    const token = new AccessToken('devkey', secret);
    token.sha256 = createHash('sha256').update(body).digest('base64');
    return token.toJwt();
  }

  function postWebhook(body: string, signature: string): request.Test {
    return request(server)
      .post('/api/v1/voice/livekit/webhook')
      .set('Content-Type', 'application/webhook+json')
      .set('Authorization', signature)
      .send(body);
  }

  function webhook(
    event: string,
    channelId: string,
  ): { expect: (status: number) => Promise<void> } {
    return {
      expect: async (status) => {
        const body = webhookBody(event, channelId);
        await postWebhook(body, await sign(body)).expect(status);
      },
    };
  }

  async function roster(
    account: Account,
    guildId: string,
    channelId: string,
  ): Promise<string[]> {
    const response = await request(server)
      .get(`/api/v1/guilds/${guildId}/voice`)
      .set('Cookie', account.cookies)
      .expect(200);
    const channels = response.body.channels as {
      channelId: string;
      participants: { userId: string }[];
    }[];
    return (
      channels
        .find((entry) => entry.channelId === channelId)
        ?.participants.map((participant) => participant.userId) ?? []
    );
  }

  async function waitForRoster(
    account: Account,
    guildId: string,
    channelId: string,
    expected: string[],
  ): Promise<void> {
    const started = Date.now();
    const wanted = [...expected].sort().join();
    let seen: string[] = [];
    while (Date.now() - started < 3000) {
      seen = await roster(account, guildId, channelId);
      if ([...seen].sort().join() === wanted) {
        return;
      }
      await delay(20);
    }
    expect([...seen].sort()).toEqual([...expected].sort());
  }

  async function listen(
    account: Account,
    guildId: string,
  ): Promise<VoiceParticipantsEvent[]> {
    const heard: VoiceParticipantsEvent[] = [];
    const socket = await connectSocket(account.cookies);
    socket.on('voice.participants_changed', (event: VoiceParticipantsEvent) =>
      heard.push(event),
    );
    expect(await emitAck(socket, 'guild.subscribe', { guildId })).toEqual({
      ok: true,
    });
    return heard;
  }

  async function login(account: Account): Promise<Account> {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email: account.email, password: 'password123' })
      .expect(200);
    return {
      ...account,
      cookies: cookieHeader(response.headers['set-cookie']),
      csrf: cookieValue(response.headers['set-cookie'], CSRF_COOKIE),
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

  async function joinGuild(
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
    const email = `${label}-${Date.now()}-${Math.random().toString(16).slice(2)}${EMAIL_DOMAIN}`;
    const response = await request(server)
      .post('/api/v1/auth/register')
      .set('Origin', origin)
      .send({
        email,
        username: `${label}_${Math.random().toString(16).slice(2, 10)}`.slice(
          0,
          32,
        ),
        password: 'password123',
      })
      .expect(201);
    return {
      id: response.body.id as string,
      email,
      cookies: cookieHeader(response.headers['set-cookie']),
      csrf: cookieValue(response.headers['set-cookie'], CSRF_COOKIE),
    };
  }

  function connectSocket(cookie: string): Promise<Socket> {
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
  email: string;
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
