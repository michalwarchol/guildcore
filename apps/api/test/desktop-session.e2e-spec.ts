import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Redis } from 'ioredis';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { sessionTokenKey } from '../src/modules/auth/session-store';
import {
  hashSessionToken,
  SESSION_ROTATE_AFTER_MS,
} from '../src/modules/auth/session-token';
import {
  DESKTOP_ORIGIN,
  SESSION_HEADER,
} from '../src/modules/auth/session-transport';
import { User } from '../src/modules/users/user.entity';
import { REDIS_CLIENT } from '../src/redis/redis.constants';

const EMAIL_DOMAIN = '@e2e-desktop.michalwarchol.com';
const HEADER = SESSION_HEADER.toLowerCase();

describe('Desktop sessions (e2e)', () => {
  let app: INestApplication<App>;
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

  async function register(): Promise<{ token: string; email: string }> {
    const suffix = Math.random().toString(16).slice(2, 12);
    const email = `desktop-${suffix}${EMAIL_DOMAIN}`;
    const response = await request(server)
      .post('/api/v1/auth/register')
      .set('Origin', DESKTOP_ORIGIN)
      .send({ email, username: `desktop_${suffix}`, password: 'password123' })
      .expect(201);
    return { email, token: response.headers[HEADER] };
  }

  function call(
    token: string,
    method: 'get' | 'post' | 'delete',
    path: string,
  ): request.Test {
    return request(server)
      [method](`/api/v1/${path}`)
      .set('Origin', DESKTOP_ORIGIN)
      .set('Authorization', `Bearer ${token}`);
  }

  it('gives the desktop app its session in a header, not in cookies', async () => {
    const { email } = await register();

    const response = await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', DESKTOP_ORIGIN)
      .send({ email, password: 'password123' })
      .expect(200);

    expect(response.headers['set-cookie']).toBeUndefined();
    expect(response.headers['access-control-allow-origin']).toBe(
      DESKTOP_ORIGIN,
    );
    const me = await call(response.headers[HEADER], 'get', 'users/me');
    expect(me.body.email).toBe(email);
    expect(me.headers[HEADER]).toBeUndefined();
  });

  it('keeps giving browsers cookies, and no header', async () => {
    const { email } = await register();
    const webUrl = app.get(ConfigService).getOrThrow<string>('webUrl');

    const response = await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', new URL(webUrl).origin)
      .send({ email, password: 'password123' })
      .expect(200);

    expect(response.headers[HEADER]).toBeUndefined();
    expect(response.headers['set-cookie']).toHaveLength(2);
  });

  it('accepts changes with the header, but only from an allowed origin', async () => {
    const { token } = await register();

    await call(token, 'post', 'guilds').send({ name: 'Desktop' }).expect(201);
    const refused = await call(token, 'post', 'guilds')
      .set('Origin', 'https://evil.test')
      .send({ name: 'Evil' })
      .expect(403);

    expect(refused.headers['access-control-allow-origin']).toBeUndefined();
    await call('not-a-session', 'post', 'guilds')
      .send({ name: 'Nobody' })
      .expect(401);
  });

  it('hands over the new token when the session rotates', async () => {
    const { token } = await register();
    const redis = app.get<Redis>(REDIS_CLIENT);
    const key = sessionTokenKey(hashSessionToken(token));
    const session = JSON.parse((await redis.get(key)) ?? '{}');
    session.createdAt = new Date(
      Date.now() - SESSION_ROTATE_AFTER_MS,
    ).toISOString();
    await redis.set(key, JSON.stringify(session), 'KEEPTTL');

    const response = await call(token, 'get', 'users/me').expect(200);

    const rotated = response.headers[HEADER];
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(token);
    expect(response.headers['set-cookie']).toBeUndefined();
    await call(token, 'get', 'users/me').expect(401);
    await call(rotated, 'get', 'users/me').expect(200);
  });

  it('opens a socket with the header and drops it on logout', async () => {
    const { token } = await register();
    await expect(openSocket('not-a-session')).rejects.toThrow('unauthorized');
    const socket = await openSocket(token);
    const dropped = new Promise((resolve) => {
      socket.once('disconnect', resolve);
    });

    const response = await call(token, 'post', 'auth/logout').expect(204);

    expect(response.headers[HEADER]).toBe('');
    await expect(dropped).resolves.toBe('io server disconnect');
    await call(token, 'get', 'users/me').expect(401);
  });

  it('clears the session when the account is deleted', async () => {
    const { token } = await register();

    const response = await call(token, 'delete', 'users/me')
      .send({ currentPassword: 'password123' })
      .expect(204);

    expect(response.headers[HEADER]).toBe('');
  });

  function openSocket(token: string): Promise<Socket> {
    const { port } = server.address() as { port: number };
    return new Promise((resolve, reject) => {
      const socket = io(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        extraHeaders: {
          origin: DESKTOP_ORIGIN,
          authorization: `Bearer ${token}`,
        },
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
