import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { DataSource, Like } from 'typeorm';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { CSRF_COOKIE } from '../src/modules/auth/session-token';
import { GuildMember } from '../src/modules/guilds/guild-member.entity';
import { MemberRole } from '../src/modules/guilds/member-role.entity';
import { Permission } from '../src/modules/guilds/permissions';
import { Role } from '../src/modules/guilds/role.entity';
import { User } from '../src/modules/users/user.entity';
import { TINY_PNG } from './tiny-png';

const EMAIL_DOMAIN = '@guilds.e2e.michalwarchol.com';

describe('Guilds and channels (e2e)', () => {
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

  it('builds a guild channel tree and hides it from non-members', async () => {
    const owner = await register('owner');
    const outsider = await register('outsider');

    const created = await request(server)
      .post('/api/v1/guilds')
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .field('name', 'Night Raid')
      .field('description', 'Weeknight group')
      .attach('icon', TINY_PNG, 'icon.png')
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'Night Raid',
      description: 'Weeknight group',
      ownerId: owner.id,
    });
    expect(signedImageUrl(created.body.iconUrl)).toContain('guild-icons/');
    const guildId = created.body.id as string;

    const listed = await request(server)
      .get('/api/v1/guilds')
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(listed.body).toEqual([
      expect.objectContaining({ id: guildId, name: 'Night Raid' }),
    ]);

    const detail = await request(server)
      .get(`/api/v1/guilds/${guildId}`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(detail.body.membership.nickname).toBeNull();

    await request(server)
      .get(`/api/v1/guilds/${guildId}`)
      .set('Cookie', outsider.cookies)
      .expect(404);

    const channel1 = await request(server)
      .post(`/api/v1/guilds/${guildId}/channels`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name: 'general', type: 'text', emoji: '💬' })
      .expect(201);
    const channel2 = await request(server)
      .post(`/api/v1/guilds/${guildId}/channels`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({
        name: 'raid',
        type: 'voice',
        emoji: '🎧',
        gameTag: 'cs2',
      })
      .expect(201);

    const section = await request(server)
      .post(`/api/v1/guilds/${guildId}/sections`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name: 'Text', channelIds: [channel1.body.id] })
      .expect(201);
    expect(
      section.body.channels.map((channel: { id: string }) => channel.id),
    ).toEqual([channel1.body.id]);

    await request(server)
      .patch(`/api/v1/channels/${channel2.body.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ sectionId: section.body.id })
      .expect(200);

    const tree = await request(server)
      .get(`/api/v1/guilds/${guildId}/channels`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(tree.body.canManage).toBe(true);
    expect(tree.body.channels).toEqual([]);
    expect(tree.body.sections).toHaveLength(1);
    expect(
      tree.body.sections[0].channels.map(
        (channel: { name: string }) => channel.name,
      ),
    ).toEqual(['general', 'raid']);

    await request(server)
      .get(`/api/v1/guilds/${guildId}/channels`)
      .set('Cookie', outsider.cookies)
      .expect(404);

    await request(server)
      .delete(`/api/v1/sections/${section.body.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(204);

    const afterDelete = await request(server)
      .get(`/api/v1/guilds/${guildId}/channels`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(afterDelete.body.sections).toEqual([]);
    expect(
      afterDelete.body.channels.map(
        (channel: { name: string }) => channel.name,
      ),
    ).toEqual(['general', 'raid']);
  });

  it('reorders sections for a manager and hides management from members', async () => {
    const owner = await register('reorderowner');
    const member = await register('reordermember');
    const guildId = (
      await request(server)
        .post('/api/v1/guilds')
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .send({ name: 'Order Guild' })
        .expect(201)
    ).body.id as string;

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

    const alpha = await request(server)
      .post(`/api/v1/guilds/${guildId}/sections`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name: 'Alpha' })
      .expect(201);
    const beta = await request(server)
      .post(`/api/v1/guilds/${guildId}/sections`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name: 'Beta' })
      .expect(201);

    const memberTree = await request(server)
      .get(`/api/v1/guilds/${guildId}/channels`)
      .set('Cookie', member.cookies)
      .expect(200);
    expect(memberTree.body.canManage).toBe(false);

    await request(server)
      .patch(`/api/v1/guilds/${guildId}/sections/order`)
      .set('Origin', origin)
      .set('Cookie', member.cookies)
      .set('X-CSRF-Token', member.csrf)
      .send({ sectionIds: [beta.body.id, alpha.body.id] })
      .expect(403);

    await request(server)
      .patch(`/api/v1/guilds/${guildId}/sections/order`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ sectionIds: [alpha.body.id] })
      .expect(400);
    await request(server)
      .patch(`/api/v1/guilds/${guildId}/sections/order`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ sectionIds: [alpha.body.id, alpha.body.id] })
      .expect(400);

    await request(server)
      .patch(`/api/v1/guilds/${guildId}/sections/order`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ sectionIds: [beta.body.id, alpha.body.id] })
      .expect(204);

    const reordered = await request(server)
      .get(`/api/v1/guilds/${guildId}/channels`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(reordered.body.canManage).toBe(true);
    expect(
      reordered.body.sections.map(
        (section: { name: string; position: number }) => ({
          name: section.name,
          position: section.position,
        }),
      ),
    ).toEqual([
      { name: 'Beta', position: 0 },
      { name: 'Alpha', position: 1 },
    ]);
  });

  it('lists seeded game tags and rejects an unknown tag', async () => {
    await request(server).get('/api/v1/game-tags').expect(401);

    const owner = await register('gametags');
    const tags = await request(server)
      .get('/api/v1/game-tags')
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(tags.body).toEqual([
      { slug: 'cs2', name: 'Counter-Strike 2' },
      { slug: 'dota2', name: 'Dota 2' },
      { slug: 'leagueoflegends', name: 'League of Legends' },
      { slug: 'battlefield6', name: 'Battlefield 6' },
    ]);

    const guildId = (
      await request(server)
        .post('/api/v1/guilds')
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .send({ name: 'Tagged Guild' })
        .expect(201)
    ).body.id as string;

    const unknown = await request(server)
      .post(`/api/v1/guilds/${guildId}/channels`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name: 'raid', type: 'voice', emoji: '🎧', gameTag: 'wow' })
      .expect(400);
    expect(unknown.body.message).toBe('gameTag must be a known game');

    const channel = await request(server)
      .post(`/api/v1/guilds/${guildId}/channels`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name: 'raid', type: 'voice', emoji: '🎧', gameTag: 'cs2' })
      .expect(201);
    expect(channel.body.gameTag).toBe('cs2');

    const cleared = await request(server)
      .patch(`/api/v1/channels/${channel.body.id}`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ gameTag: 'wow' })
      .expect(400);
    expect(cleared.body.message).toBe('gameTag must be a known game');
  });

  it('reports each member tier from their role permissions', async () => {
    const owner = await register('tierowner');
    const moderator = await register('tiermoderator');
    const member = await register('tiermember');
    const guildId = (
      await request(server)
        .post('/api/v1/guilds')
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .send({ name: 'Tier Guild' })
        .expect(201)
    ).body.id as string;

    const invitation = await request(server)
      .post(`/api/v1/guilds/${guildId}/invitations`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(201);
    for (const person of [moderator, member]) {
      await request(server)
        .post(`/api/v1/invitations/${invitation.body.token}/accept`)
        .set('Origin', origin)
        .set('Cookie', person.cookies)
        .set('X-CSRF-Token', person.csrf)
        .expect(200);
    }

    const dataSource = app.get(DataSource);
    const roles = await dataSource
      .getRepository(Role)
      .find({ where: { guildId }, order: { position: 'ASC' } });
    expect(
      roles.map((role) => [role.name, role.permissions, role.tier]),
    ).toEqual([
      ['Everyone', expect.any(Number), null],
      ['Moderator', Permission.MANAGE_GUILD, 'moderator'],
      ['Administrator', Permission.ADMINISTRATOR, 'administrator'],
    ]);
    const moderatorRole = roles[1];
    await dataSource.getRepository(MemberRole).save(
      dataSource.getRepository(MemberRole).create({
        guildId,
        userId: moderator.id,
        roleId: moderatorRole.id,
      }),
    );

    const list = await request(server)
      .get(`/api/v1/guilds/${guildId}/members`)
      .set('Cookie', member.cookies)
      .expect(200);
    const tiers = new Map(
      [...list.body.online, ...list.body.offline].map(
        (person: { id: string; tier: string }) => [person.id, person.tier],
      ),
    );
    expect(tiers).toEqual(
      new Map([
        [owner.id, 'administrator'],
        [moderator.id, 'moderator'],
        [member.id, 'member'],
      ]),
    );
  });

  it('lets administrators and moderators change member tiers within their own', async () => {
    const owner = await register('rankowner');
    const admin = await register('rankadmin');
    const moderator = await register('rankmoderator');
    const member = await register('rankmember');
    const outsider = await register('rankoutsider');
    const guildId = (
      await request(server)
        .post('/api/v1/guilds')
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .send({ name: 'Rank Guild' })
        .expect(201)
    ).body.id as string;
    const invitation = await request(server)
      .post(`/api/v1/guilds/${guildId}/invitations`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(201);
    for (const person of [admin, moderator, member]) {
      await request(server)
        .post(`/api/v1/invitations/${invitation.body.token}/accept`)
        .set('Origin', origin)
        .set('Cookie', person.cookies)
        .set('X-CSRF-Token', person.csrf)
        .expect(200);
    }

    const setTier = (
      actor: { cookies: string; csrf: string },
      targetId: string,
      tier: unknown,
    ) =>
      request(server)
        .put(`/api/v1/guilds/${guildId}/members/${targetId}/tier`)
        .set('Origin', origin)
        .set('Cookie', actor.cookies)
        .set('X-CSRF-Token', actor.csrf)
        .send({ tier });
    const tiers = async (): Promise<Map<string, string>> => {
      const list = await request(server)
        .get(`/api/v1/guilds/${guildId}/members`)
        .set('Cookie', owner.cookies)
        .expect(200);
      return new Map(
        [...list.body.online, ...list.body.offline].map(
          (person: { id: string; tier: string }) => [person.id, person.tier],
        ),
      );
    };

    // A member cannot change anyone.
    await setTier(member, moderator.id, 'moderator').expect(403);

    // The owner promotes and demotes.
    await setTier(owner, admin.id, 'moderator').expect(204);
    await setTier(owner, admin.id, 'administrator').expect(204);
    await setTier(owner, moderator.id, 'moderator').expect(204);
    expect(await tiers()).toEqual(
      new Map([
        [owner.id, 'administrator'],
        [admin.id, 'administrator'],
        [moderator.id, 'moderator'],
        [member.id, 'member'],
      ]),
    );
    const moderatorView = await request(server)
      .get(`/api/v1/guilds/${guildId}/members`)
      .set('Cookie', moderator.cookies)
      .expect(200);
    expect(moderatorView.body.viewerTier).toBe('moderator');

    // A moderator works at or below their own tier.
    await setTier(moderator, member.id, 'administrator').expect(403);
    await setTier(moderator, admin.id, 'member').expect(403);
    await setTier(moderator, member.id, 'moderator').expect(204);
    await setTier(moderator, member.id, 'member').expect(204);
    await setTier(moderator, member.id, 'member').expect(204);

    // Nobody changes themselves or the owner.
    await setTier(moderator, moderator.id, 'member').expect(403);
    await setTier(admin, admin.id, 'member').expect(403);
    await setTier(admin, owner.id, 'member').expect(403);

    // An administrator can demote another administrator.
    await setTier(admin, moderator.id, 'administrator').expect(204);
    await setTier(admin, moderator.id, 'member').expect(204);

    await setTier(outsider, member.id, 'moderator').expect(404);
    await setTier(owner, outsider.id, 'moderator').expect(404);
    await setTier(owner, member.id, 'owner').expect(400);
    await request(server)
      .put(`/api/v1/guilds/${guildId}/members/${member.id}/tier`)
      .send({ tier: 'moderator' })
      .expect(401);

    expect(await tiers()).toEqual(
      new Map([
        [owner.id, 'administrator'],
        [admin.id, 'administrator'],
        [moderator.id, 'member'],
        [member.id, 'member'],
      ]),
    );
    const assignments = await app
      .get(DataSource)
      .getRepository(MemberRole)
      .count({ where: { guildId, userId: moderator.id } });
    expect(assignments).toBe(1);
  });

  it('lists members by role and lets a manager remove anyone but the owner', async () => {
    const owner = await register('membersowner');
    const member = await register('membersmember');
    const extra = await register('membersextra');
    const outsider = await register('membersoutsider');
    const guildId = (
      await request(server)
        .post('/api/v1/guilds')
        .set('Origin', origin)
        .set('Cookie', owner.cookies)
        .set('X-CSRF-Token', owner.csrf)
        .send({ name: 'Member Guild' })
        .expect(201)
    ).body.id as string;

    const invitation = await request(server)
      .post(`/api/v1/guilds/${guildId}/invitations`)
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .expect(201);
    for (const person of [member, extra]) {
      await request(server)
        .post(`/api/v1/invitations/${invitation.body.token}/accept`)
        .set('Origin', origin)
        .set('Cookie', person.cookies)
        .set('X-CSRF-Token', person.csrf)
        .expect(200);
    }

    const users = app.get(DataSource).getRepository(User);
    await users.update({ id: owner.id }, { displayName: 'Zara Owner' });
    await users.update({ id: member.id }, { displayName: 'Ada Member' });
    await users.update({ id: extra.id }, { displayName: 'Bea Extra' });

    await request(server).get(`/api/v1/guilds/${guildId}/members`).expect(401);
    await request(server)
      .get(`/api/v1/guilds/${guildId}/members`)
      .set('Cookie', outsider.cookies)
      .expect(404);

    const ownerList = await request(server)
      .get(`/api/v1/guilds/${guildId}/members`)
      .set('Cookie', owner.cookies)
      .expect(200);
    expect(ownerList.body.ownerId).toBe(owner.id);
    expect(ownerList.body.canManageMembers).toBe(true);
    expect(
      ownerList.body.online.map((person: { id: string }) => person.id),
    ).toEqual([owner.id]);
    expect(
      [...ownerList.body.online, ...ownerList.body.offline].map(
        (person: {
          id: string;
          displayName: string;
          avatarUrl: string | null;
        }) => ({
          id: person.id,
          displayName: person.displayName,
          avatarUrl: person.avatarUrl,
        }),
      ),
    ).toEqual([
      { id: owner.id, displayName: 'Zara Owner', avatarUrl: null },
      { id: member.id, displayName: 'Ada Member', avatarUrl: null },
      { id: extra.id, displayName: 'Bea Extra', avatarUrl: null },
    ]);

    const memberList = await request(server)
      .get(`/api/v1/guilds/${guildId}/members`)
      .set('Cookie', member.cookies)
      .expect(200);
    expect(memberList.body.canManageMembers).toBe(false);
    expect([
      ...memberList.body.online,
      ...memberList.body.offline,
    ]).toHaveLength(3);

    await request(server)
      .delete(`/api/v1/guilds/${guildId}/members/${extra.id}`)
      .set('Origin', origin)
      .set('Cookie', member.cookies)
      .set('X-CSRF-Token', member.csrf)
      .expect(403);
    await request(server)
      .delete(`/api/v1/guilds/${guildId}/members/${extra.id}`)
      .set('Origin', origin)
      .set('Cookie', outsider.cookies)
      .set('X-CSRF-Token', outsider.csrf)
      .expect(404);

    await app
      .get(DataSource)
      .getRepository(Role)
      .update(
        { guildId, isDefault: true },
        { permissions: Permission.MANAGE_GUILD },
      );

    await request(server)
      .delete(`/api/v1/guilds/${guildId}/members/${owner.id}`)
      .set('Origin', origin)
      .set('Cookie', member.cookies)
      .set('X-CSRF-Token', member.csrf)
      .expect(403);
    await request(server)
      .delete(`/api/v1/guilds/${guildId}/members/${extra.id}`)
      .set('Origin', origin)
      .set('Cookie', member.cookies)
      .set('X-CSRF-Token', member.csrf)
      .expect(204);

    const dataSource = app.get(DataSource);
    expect(
      await dataSource.getRepository(GuildMember).count({
        where: { guildId, userId: extra.id },
      }),
    ).toBe(0);
    expect(
      await dataSource.getRepository(MemberRole).count({
        where: { guildId, userId: extra.id },
      }),
    ).toBe(0);

    const afterRemoval = await request(server)
      .get(`/api/v1/guilds/${guildId}/members`)
      .set('Cookie', member.cookies)
      .expect(200);
    expect(afterRemoval.body.canManageMembers).toBe(true);
    expect(
      afterRemoval.body.online.map((person: { id: string }) => person.id),
    ).toEqual([member.id]);
    expect(
      afterRemoval.body.offline.map((person: { id: string }) => person.id),
    ).toEqual([owner.id]);
  });

  it('rejects unauthenticated and invalid guild writes', async () => {
    await request(server).get('/api/v1/guilds').expect(401);
    const owner = await register('invalid');
    await request(server)
      .post('/api/v1/guilds')
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name: '' })
      .expect(400);
    const plain = await request(server)
      .post('/api/v1/guilds')
      .set('Origin', origin)
      .set('Cookie', owner.cookies)
      .set('X-CSRF-Token', owner.csrf)
      .send({ name: 'Plain Guild' })
      .expect(201);
    expect(plain.body.iconUrl).toBeNull();
    await request(server)
      .get('/api/v1/guilds/not-a-uuid')
      .set('Cookie', owner.cookies)
      .expect(400);
  });

  async function register(label: string): Promise<{
    id: string;
    cookies: string;
    csrf: string;
  }> {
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
});

function signedImageUrl(value: unknown): string {
  expect(typeof value).toBe('string');
  const url = value as string;
  expect(url).toContain('signature=');
  return decodeURIComponent(url);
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
