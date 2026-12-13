import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { DataSource, Like } from 'typeorm';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { CSRF_COOKIE } from '../src/modules/auth/session-token';
import { User } from '../src/modules/users/user.entity';

const EMAIL_DOMAIN = '@e2e-sessions.michalwarchol.com';
const DESKTOP_UA =
  'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';
const PHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

type Signed = { cookies: string; csrf: string };

describe('Sessions and activity (e2e)', () => {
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
    await app
      .get(DataSource)
      .getRepository(User)
      .delete({ email: Like(`%${EMAIL_DOMAIN}`) });
    await app.close();
  });

  async function register(label: string): Promise<Signed & { email: string }> {
    const email = uniqueEmail(label);
    const response = await request(server)
      .post('/api/v1/auth/register')
      .set('Origin', origin)
      .set('User-Agent', DESKTOP_UA)
      .send({ email, username: uniqueUsername(label), password: 'password123' })
      .expect(201);
    return { email, ...signedFrom(response.headers['set-cookie']) };
  }

  async function login(email: string, userAgent: string): Promise<Signed> {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('User-Agent', userAgent)
      .send({ email, password: 'password123' })
      .expect(200);
    return signedFrom(response.headers['set-cookie']);
  }

  function listSessions(signed: Signed): request.Test {
    return request(server)
      .get('/api/v1/auth/sessions')
      .set('Cookie', signed.cookies);
  }

  function revoke(signed: Signed, path: string): request.Test {
    return request(server)
      .delete(`/api/v1/auth/${path}`)
      .set('Origin', origin)
      .set('Cookie', signed.cookies)
      .set('X-CSRF-Token', signed.csrf);
  }

  it('lists active sessions with client details and the current one marked', async () => {
    const desktop = await register('list');
    await login(desktop.email, PHONE_UA);

    const response = await listSessions(desktop).expect(200);

    expect(response.body).toHaveLength(2);
    const current = response.body.find(
      (session: { current: boolean }) => session.current,
    );
    expect(current).toMatchObject({ userAgent: DESKTOP_UA });
    expect(typeof current.ip).toBe('string');
    expect(
      response.body.some(
        (session: { userAgent: string; current: boolean }) =>
          !session.current && session.userAgent === PHONE_UA,
      ),
    ).toBe(true);
    expect(JSON.stringify(response.body)).not.toMatch(/sessionHash|token/i);
  });

  it('signs out another session and drops its open socket', async () => {
    const desktop = await register('revoke');
    const phone = await login(desktop.email, PHONE_UA);
    const socket = await openSocket(httpPort(server), phone.cookies);
    const disconnected = waitForDisconnect(socket);

    const sessions = await listSessions(desktop).expect(200);
    const phoneSession = sessions.body.find(
      (session: { current: boolean }) => !session.current,
    );
    await revoke(desktop, `sessions/${phoneSession.id}`).expect(204);

    await expect(disconnected).resolves.toBe('io server disconnect');
    await request(server)
      .get('/api/v1/users/me')
      .set('Cookie', phone.cookies)
      .expect(401);
    await request(server)
      .get('/api/v1/users/me')
      .set('Cookie', desktop.cookies)
      .expect(200);
    await revoke(desktop, `sessions/${phoneSession.id}`).expect(404);
  });

  it('refuses to revoke the current session, someone else’s or a bad id', async () => {
    const owner = await register('guard');
    const stranger = await register('stranger');
    const ownSessions = await listSessions(owner).expect(200);
    const strangerSessions = await listSessions(stranger).expect(200);

    await revoke(owner, `sessions/${ownSessions.body[0].id}`).expect(400);
    await revoke(owner, `sessions/${strangerSessions.body[0].id}`).expect(404);
    await revoke(owner, `sessions/${randomUUID()}`).expect(404);
    await revoke(owner, 'sessions/not-a-uuid').expect(400);
    await request(server)
      .get('/api/v1/users/me')
      .set('Cookie', stranger.cookies)
      .expect(200);
  });

  it('signs out every other session at once', async () => {
    const desktop = await register('others');
    const phone = await login(desktop.email, PHONE_UA);
    const tablet = await login(desktop.email, PHONE_UA);

    await revoke(desktop, 'sessions').expect(204);

    const sessions = await listSessions(desktop).expect(200);
    expect(sessions.body).toHaveLength(1);
    expect(sessions.body[0].current).toBe(true);
    for (const signed of [phone, tablet]) {
      await request(server)
        .get('/api/v1/users/me')
        .set('Cookie', signed.cookies)
        .expect(401);
    }
  });

  it('drops the open socket on logout', async () => {
    const signed = await register('logout');
    const socket = await openSocket(httpPort(server), signed.cookies);
    const disconnected = waitForDisconnect(socket);

    await request(server)
      .post('/api/v1/auth/logout')
      .set('Origin', origin)
      .set('Cookie', signed.cookies)
      .set('X-CSRF-Token', signed.csrf)
      .expect(204);

    await expect(disconnected).resolves.toBe('io server disconnect');
  });

  it('lists recent security activity newest first', async () => {
    const signed = await register('activity');
    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email: signed.email, password: 'wrong-password' })
      .expect(401);
    await login(signed.email, PHONE_UA);
    await revoke(signed, 'sessions').expect(204);

    const response = await request(server)
      .get('/api/v1/auth/activity')
      .set('Cookie', signed.cookies)
      .expect(200);

    expect(
      response.body.map((event: { action: string }) => event.action),
    ).toEqual(['session_revoke', 'login_success', 'login_failure', 'register']);

    const limited = await request(server)
      .get('/api/v1/auth/activity?limit=2')
      .set('Cookie', signed.cookies)
      .expect(200);
    expect(limited.body).toHaveLength(2);
    await request(server)
      .get('/api/v1/auth/activity?limit=0')
      .set('Cookie', signed.cookies)
      .expect(400);
  });

  it('requires a session and a CSRF token', async () => {
    const signed = await register('anon');

    await request(server).get('/api/v1/auth/sessions').expect(401);
    await request(server).get('/api/v1/auth/activity').expect(401);
    await request(server)
      .delete('/api/v1/auth/sessions')
      .set('Origin', origin)
      .set('Cookie', signed.cookies)
      .set('X-CSRF-Token', 'not-the-token')
      .expect(403);
  });
});

function uniqueEmail(label: string): string {
  return `${label}-${Date.now()}-${Math.random().toString(16).slice(2)}${EMAIL_DOMAIN}`;
}

function uniqueUsername(label: string): string {
  return `${label}_${Math.random().toString(16).slice(2, 10)}`.slice(0, 32);
}

function signedFrom(setCookie: string | string[] | undefined): Signed {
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
