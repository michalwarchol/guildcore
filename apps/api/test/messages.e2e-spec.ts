import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getDiskToken, type StorageDisk } from '@nestjs/storage';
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
import { IMAGES_DISK } from '../src/storage/images';
import { TINY_PNG } from './tiny-png';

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
    // Guilds go first, as the app requires before deleting an owner. Deleting
    // both at once would update (author, pinner) and delete a message's channel
    // in one statement, which PostgreSQL's foreign key check refuses.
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

  it('pins and unpins messages, capped per channel and live to subscribers', async () => {
    const owner = await register('pinowner');
    const member = await register('pinmember');
    const outsider = await register('pinout');
    const guildId = await createGuild(owner, 'Pin Guild');
    await join(owner, member, guildId);
    const channelId = await createChannel(owner, guildId, 'pins', 'text');
    const first = await send(owner, channelId, 'first');
    const second = await send(owner, channelId, 'second');

    const memberSocket = await connect(member.cookies);
    const updated: Array<{ id: string; pinnedAt: string | null }> = [];
    memberSocket.on('message.updated', (event) => updated.push(event));
    try {
      expect(await subscribe(memberSocket, channelId)).toEqual({ ok: true });

      const pinned = await pin(member, first.body.id as string).expect(200);
      expect(pinned.body).toMatchObject({
        id: first.body.id,
        pinnedAt: expect.any(String),
        pinnedBy: { id: member.id },
        editedAt: null,
      });
      await waitFor(() => updated.length === 1);
      expect(updated[0]).toMatchObject({
        id: first.body.id,
        pinnedAt: pinned.body.pinnedAt,
      });

      // Pinning again changes nothing and tells nobody.
      const again = await pin(owner, first.body.id as string).expect(200);
      expect(again.body.pinnedAt).toBe(pinned.body.pinnedAt);
      expect(again.body.pinnedBy).toMatchObject({ id: member.id });
      await pin(owner, second.body.id as string).expect(200);
      await waitFor(() => updated.length === 2);

      const list = await request(server)
        .get(`/api/v1/channels/${channelId}/pins`)
        .set('Cookie', member.cookies)
        .expect(200);
      expect(
        list.body.messages.map((message: { id: string }) => message.id),
      ).toEqual([second.body.id, first.body.id]);
      await request(server)
        .get(`/api/v1/channels/${channelId}/pins`)
        .set('Cookie', outsider.cookies)
        .expect(404);

      const unpinned = await unpin(member, first.body.id as string).expect(200);
      expect(unpinned.body).toMatchObject({ pinnedAt: null, pinnedBy: null });
      await waitFor(() => updated.length === 3);
      await unpin(member, first.body.id as string).expect(200);
      await delay(100);
      expect(updated).toHaveLength(3);

      // Removing a pinned message takes it off the list.
      await request(server)
        .delete(`/api/v1/messages/${second.body.id}`)
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .expect(204);
      const afterRemove = await request(server)
        .get(`/api/v1/channels/${channelId}/pins`)
        .set('Cookie', member.cookies)
        .expect(200);
      expect(afterRemove.body.messages).toEqual([]);
      await pin(member, second.body.id as string).expect(409);
    } finally {
      memberSocket.close();
    }

    await pin(outsider, first.body.id as string).expect(404);
    await pin(member, randomUUID()).expect(404);
    await request(server)
      .put(`/api/v1/messages/${first.body.id}/pin`)
      .set('Origin', origin)
      .set('Cookie', member.cookies)
      .expect(403);

    // Fill the channel to the cap directly; the next pin is refused.
    const fillers: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      const filler = await send(owner, channelId, `filler ${index}`);
      fillers.push(filler.body.id as string);
    }
    await app
      .get(DataSource)
      .query(
        `UPDATE messages SET pinned_at = now(), pinned_by_id = $1 WHERE id = ANY($2::uuid[])`,
        [owner.id, fillers],
      );
    const full = await pin(member, first.body.id as string).expect(409);
    expect(full.body.message).toBe(
      'This channel already has 50 pinned messages',
    );
    await unpin(member, fillers[0]).expect(200);
    await pin(member, first.body.id as string).expect(200);

    await app
      .get(DataSource)
      .getRepository(Role)
      .update(
        { guildId, isDefault: true },
        { permissions: Permission.VIEW_CHANNEL },
      );
    await unpin(member, first.body.id as string).expect(403);
    await request(server)
      .get(`/api/v1/channels/${channelId}/pins`)
      .set('Cookie', member.cookies)
      .expect(200);

    const docs = await request(server).get('/api/docs-json').expect(200);
    expect(docs.body.paths['/api/v1/channels/{channelId}/pins']).toBeDefined();
    expect(docs.body.paths['/api/v1/messages/{messageId}/pin']).toBeDefined();
  });

  it('loads a window around a message and pages out from it both ways', async () => {
    const owner = await register('winowner');
    const outsider = await register('winout');
    const guildId = await createGuild(owner, 'Window Guild');
    const channelId = await createChannel(owner, guildId, 'window', 'text');
    const otherChannel = await createChannel(owner, guildId, 'other', 'text');
    const ids: string[] = [];
    for (let index = 0; index < 9; index += 1) {
      const sent = await send(owner, channelId, `m${index}`);
      ids.push(sent.body.id as string);
    }
    // Equal timestamps for a few rows check the id tie-breaker.
    await app
      .get(DataSource)
      .query(`UPDATE messages SET created_at = $1 WHERE id = ANY($2::uuid[])`, [
        '2026-01-01T00:00:00.000Z',
        ids.slice(0, 4),
      ]);
    const expected = (
      await app
        .get(DataSource)
        .getRepository(Message)
        .find({
          where: { channelId },
          order: { createdAt: 'DESC', id: 'DESC' },
        })
    ).map((message) => message.id);
    const target = expected[4];

    const around = await history(owner, channelId, {
      around: target,
      limit: 3,
    });
    expect(
      around.body.messages.map((message: { id: string }) => message.id),
    ).toEqual(expected.slice(3, 6));
    expect(around.body.nextCursor).toEqual(expect.any(String));
    expect(around.body.newerCursor).toEqual(expect.any(String));

    const seen: string[] = [target];
    let newer: string | null = (
      await history(owner, channelId, { around: target, limit: 1 })
    ).body.newerCursor;
    while (newer) {
      const page = await history(owner, channelId, { after: newer, limit: 1 });
      seen.unshift(
        ...page.body.messages.map((message: { id: string }) => message.id),
      );
      newer = page.body.newerCursor;
    }
    let older: string | null = (
      await history(owner, channelId, { around: target, limit: 1 })
    ).body.nextCursor;
    while (older) {
      const page = await history(owner, channelId, { cursor: older, limit: 1 });
      seen.push(
        ...page.body.messages.map((message: { id: string }) => message.id),
      );
      older = page.body.nextCursor;
    }
    expect(seen).toEqual(expected);

    const newest = await history(owner, channelId, { around: expected[0] });
    expect(newest.body.newerCursor).toBeNull();
    expect(newest.body.messages).toHaveLength(9);

    await history(owner, otherChannel, { around: target }).expect(404);
    await history(owner, channelId, { around: randomUUID() }).expect(404);
    await history(owner, channelId, { around: 'not-a-uuid' }).expect(400);
    await history(owner, channelId, {
      around: target,
      cursor: around.body.nextCursor as string,
    }).expect(400);
    await history(owner, channelId, { after: 'not-a-cursor' }).expect(400);
    await history(outsider, channelId, { around: target }).expect(404);
  });

  it('fans typing state out to other channel subscribers', async () => {
    const owner = await register('typeowner');
    const member = await register('typemember');
    const outsider = await register('typeout');
    const guildId = await createGuild(owner, 'Typing Guild');
    await join(owner, member, guildId);
    const channelId = await createChannel(owner, guildId, 'general', 'text');

    const ownerSocket = await connect(owner.cookies);
    const memberSocket = await connect(member.cookies);
    const outsiderSocket = await connect(outsider.cookies);
    const ownerSaw: unknown[] = [];
    const memberSaw: Record<string, unknown>[] = [];
    const outsiderSaw: unknown[] = [];
    ownerSocket.on('channel.typing', (event) => ownerSaw.push(event));
    memberSocket.on('channel.typing', (event: Record<string, unknown>) =>
      memberSaw.push(event),
    );
    outsiderSocket.on('channel.typing', (event) => outsiderSaw.push(event));

    try {
      expect(
        await emitAck(ownerSocket, 'channel.typing.start', { channelId }),
      ).toEqual({ ok: false, message: 'Not subscribed' });
      expect(
        await emitAck(ownerSocket, 'channel.typing.start', {
          channelId: 'nope',
        }),
      ).toEqual({ ok: false, message: 'channelId must be a UUID' });
      expect(await emitAck(ownerSocket, 'channel.typing.start', {})).toEqual({
        ok: false,
        message: 'channelId is required',
      });

      expect(await subscribe(ownerSocket, channelId)).toEqual({ ok: true });
      expect(await subscribe(memberSocket, channelId)).toEqual({ ok: true });
      await subscribe(outsiderSocket, channelId);
      expect(
        await emitAck(outsiderSocket, 'channel.typing.start', { channelId }),
      ).toEqual({ ok: false, message: 'Not subscribed' });

      expect(
        await emitAck(ownerSocket, 'channel.typing.start', { channelId }),
      ).toEqual({ ok: true });
      await waitFor(() => memberSaw.length === 1);
      expect(memberSaw[0]).toEqual({
        channelId,
        typing: true,
        user: {
          id: owner.id,
          username: expect.any(String),
          displayName: expect.any(String),
          avatarUrl: null,
        },
      });

      expect(
        await emitAck(ownerSocket, 'channel.typing.stop', { channelId }),
      ).toEqual({ ok: true });
      await waitFor(() => memberSaw.length === 2);
      expect(memberSaw[1]).toEqual({
        channelId,
        typing: false,
        userId: owner.id,
      });

      // A repeated stop is a no-op.
      await emitAck(ownerSocket, 'channel.typing.stop', { channelId });

      // Unsubscribing while typing announces the stop.
      await emitAck(ownerSocket, 'channel.typing.start', { channelId });
      await waitFor(() => memberSaw.length === 3);
      await unsubscribe(ownerSocket, channelId);
      await waitFor(() => memberSaw.length === 4);
      expect(memberSaw[3]).toMatchObject({ typing: false, userId: owner.id });

      // Disconnecting while typing announces the stop.
      await subscribe(ownerSocket, channelId);
      await emitAck(ownerSocket, 'channel.typing.start', { channelId });
      await waitFor(() => memberSaw.length === 5);
      ownerSocket.close();
      await waitFor(() => memberSaw.length === 6);
      expect(memberSaw[5]).toMatchObject({ typing: false, userId: owner.id });

      await delay(100);
      expect(memberSaw).toHaveLength(6);
      expect(ownerSaw).toHaveLength(0);
      expect(outsiderSaw).toHaveLength(0);
    } finally {
      ownerSocket.close();
      memberSocket.close();
      outsiderSocket.close();
    }
  });

  it('sends images and attachments, validates them, and purges them on delete', async () => {
    const owner = await register('fileowner');
    const author = await register('fileauthor');
    const guildId = await createGuild(owner, 'File Guild');
    await join(owner, author, guildId);
    const channelId = await createChannel(owner, guildId, 'media', 'text');
    const disk = app.get<StorageDisk>(getDiskToken(IMAGES_DISK));
    const post = (account: Account = author) =>
      request(server)
        .post(`/api/v1/channels/${channelId}/messages`)
        .set('Origin', origin)
        .set('Cookie', account.cookies)
        .set('X-CSRF-Token', account.csrf);
    const filesOf = async (messageId: string): Promise<string[]> => {
      const stored = await app
        .get(DataSource)
        .getRepository(Message)
        .findOneByOrFail({ id: messageId });
      return stored.parts.flatMap((part) =>
        part.type === 'image' || part.type === 'attachment' ? [part.key] : [],
      );
    };

    const clientMessageId = randomUUID();
    const created = await post()
      .field('clientMessageId', clientMessageId)
      .field('parts', JSON.stringify([{ type: 'text', text: 'screens' }]))
      .attach('images', TINY_PNG, 'one.png')
      .attach('images', TINY_PNG, {
        filename: 'two.jpg',
        contentType: 'image/jpeg',
      })
      .attach('attachments', TINY_PDF, '../../plan.pdf')
      .attach('attachments', Buffer.from('name,score\nada,9\n'), 'scores.csv')
      .expect(201);
    expect(created.body.parts).toEqual([
      { type: 'text', text: 'screens' },
      {
        type: 'image',
        url: expect.stringContaining('message-images%2F'),
        contentType: 'image/png',
        size: TINY_PNG.length,
      },
      {
        type: 'image',
        url: expect.stringContaining('message-images%2F'),
        contentType: 'image/png',
        size: TINY_PNG.length,
      },
      {
        type: 'attachment',
        url: expect.stringContaining('message-attachments%2F'),
        filename: 'plan.pdf',
        contentType: 'application/pdf',
        size: TINY_PDF.length,
      },
      {
        type: 'attachment',
        url: expect.stringContaining('message-attachments%2F'),
        filename: 'scores.csv',
        contentType: 'text/plain; charset=utf-8',
        size: 17,
      },
    ]);
    for (const part of created.body.parts as { key?: string }[]) {
      expect(part.key).toBeUndefined();
    }
    const keys = await filesOf(created.body.id as string);
    expect(keys).toHaveLength(4);
    for (const key of keys) {
      expect(await disk.exists(key)).toBe(true);
    }

    // A replay returns the original message and does not keep the re-sent files.
    const before = await countKeys(disk);
    const replay = await post()
      .field('clientMessageId', clientMessageId)
      .attach('images', TINY_PNG, 'again.png')
      .expect(200);
    expect(replay.body.id).toBe(created.body.id);
    expect(replay.body.parts).toHaveLength(5);
    expect(await countKeys(disk)).toBe(before);

    const imageOnly = await post()
      .attach('images', TINY_PNG, 'solo.png')
      .expect(201);
    expect(imageOnly.body.parts).toEqual([
      expect.objectContaining({ type: 'image' }),
    ]);

    // Types come from the bytes, never from the declared type or the file name.
    const rejected = await countKeys(disk);
    await post()
      .attach('images', Buffer.from('<html><script>alert(1)</script>'), {
        filename: 'x.png',
        contentType: 'image/png',
      })
      .expect(415);
    const pdfAsImage = await post()
      .attach('images', TINY_PDF, 'doc.png')
      .expect(415);
    expect(pdfAsImage.body.message).toBe(
      'doc.png is not a supported image. Use JPEG, PNG, WebP or GIF.',
    );
    const exe = await post()
      .attach(
        'attachments',
        Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]),
        'a.exe',
      )
      .expect(415);
    expect(exe.body.message).toMatch(/^a\.exe is not a supported file\./);
    const windows1252 = await post()
      .attach(
        'attachments',
        Buffer.from('name,city\nZo\xe9,Montr\xe9al\n', 'latin1'),
        'scores.csv',
      )
      .expect(415);
    expect(windows1252.body.message).toMatch(/^scores\.csv /);
    await post().attach('avatars', TINY_PNG, 'a.png').expect(400);
    const tooMany = post();
    for (let i = 0; i < 11; i += 1) {
      tooMany.attach('images', TINY_PNG, `${i}.png`);
    }
    const tooManyResponse = await tooMany;
    expect([400, 413]).toContain(tooManyResponse.status);
    await post().field('parts', '[]').expect(400);
    await post().field('parts', 'not json').expect(400);
    await post()
      .field(
        'parts',
        JSON.stringify([{ type: 'image', key: 'user-avatars/x.png' }]),
      )
      .expect(400);
    // A file stored before the handler rejects the request is deleted again.
    await post()
      .field('parts', JSON.stringify([{ type: 'text', text: '   ' }]))
      .attach('images', TINY_PNG, 'blank.png')
      .expect(400);
    expect(await countKeys(disk)).toBe(rejected);

    const edited = await request(server)
      .patch(`/api/v1/messages/${created.body.id}`)
      .set('Origin', origin)
      .set('Cookie', author.cookies)
      .set('X-CSRF-Token', author.csrf)
      .send({ parts: [{ type: 'text', text: 'new caption' }] })
      .expect(200);
    expect(edited.body.parts).toHaveLength(5);
    expect(edited.body.parts[0]).toEqual({ type: 'text', text: 'new caption' });
    expect(await filesOf(created.body.id as string)).toEqual(keys);

    await request(server)
      .delete(`/api/v1/messages/${created.body.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(204);
    for (const key of keys) {
      expect(await disk.exists(key)).toBe(false);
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

  function pin(account: Account, messageId: string): request.Test {
    return request(server)
      .put(`/api/v1/messages/${messageId}/pin`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf);
  }

  function unpin(account: Account, messageId: string): request.Test {
    return request(server)
      .delete(`/api/v1/messages/${messageId}/pin`)
      .set('Origin', origin)
      .set('Cookie', account.cookies)
      .set('X-CSRF-Token', account.csrf);
  }

  function history(
    account: Account,
    channelId: string,
    query: Record<string, string | number>,
  ): request.Test {
    return request(server)
      .get(`/api/v1/channels/${channelId}/messages`)
      .query(query)
      .set('Cookie', account.cookies)
      .expect((response) => {
        if (response.status >= 500) {
          throw new Error(`Unexpected ${response.status}`);
        }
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

const TINY_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
);

async function countKeys(disk: StorageDisk): Promise<number> {
  let count = 0;
  for await (const entry of disk.listAll({ prefix: 'message-' })) {
    void entry;
    count += 1;
  }
  return count;
}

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
