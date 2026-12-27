import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { GuildMember } from './guild-member.entity';
import { Guild } from './guild.entity';
import { GuildsService } from './guilds.service';
import { EVERYONE_PERMISSIONS, Permission } from './permissions';
import { MemberRole } from './member-role.entity';
import { Role } from './role.entity';
import { User } from '../users/user.entity';

const sessions = { removeSocketsFromRoom: jest.fn() };
const presence = { onlineAmong: jest.fn() };
const users = { setPrimaryGuildIfUnset: jest.fn() };

describe('GuildsService image keys', () => {
  const guilds = {
    findOne: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
  };
  const members = {
    findOne: jest.fn(),
  };
  const images = {
    discard: jest.fn(),
    sign: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn(),
  };
  const notifications = {
    createWith: jest.fn(),
    publishCreated: jest.fn(),
    removeForMemberWith: jest.fn(),
  };

  let service: GuildsService;

  beforeEach(() => {
    jest.clearAllMocks();
    presence.onlineAmong.mockResolvedValue(new Set<string>());
    service = new GuildsService(
      dataSource as unknown as DataSource,
      guilds as unknown as Repository<Guild>,
      members as unknown as Repository<GuildMember>,
      {} as Repository<Role>,
      images as unknown as StoredImages,
      notifications as never,
      sessions as never,
      presence as never,
      users as never,
    );
    jest.spyOn(service, 'assertPermission').mockResolvedValue(undefined);
  });

  it('replaces the stored icon and deletes the previous object', async () => {
    const guild = guildRecord('guild-icons/old.png');
    guilds.findOne.mockResolvedValue(guild);
    guilds.save.mockImplementation(async (value: Guild) => value);

    const saved = await service.update('user-id', guild.id, {
      iconKey: 'guild-icons/new.png',
    });

    expect(saved.iconKey).toBe('guild-icons/new.png');
    expect(images.discard).toHaveBeenCalledTimes(1);
    expect(images.discard).toHaveBeenCalledWith('guild-icons/old.png');
  });

  it('deletes a newly uploaded icon when the guild save fails', async () => {
    guilds.findOne.mockResolvedValue(guildRecord('guild-icons/old.png'));
    guilds.save.mockRejectedValue(new Error('database unavailable'));

    await expect(
      service.update('user-id', 'guild-id', { iconKey: 'guild-icons/new.png' }),
    ).rejects.toThrow('database unavailable');

    expect(images.discard).toHaveBeenCalledTimes(1);
    expect(images.discard).toHaveBeenCalledWith('guild-icons/new.png');
  });

  it('deletes a newly uploaded icon when guild creation fails', async () => {
    dataSource.transaction.mockRejectedValue(new Error('database unavailable'));

    await expect(
      service.create('owner-id', {
        name: 'Night Raid',
        iconKey: 'guild-icons/new.png',
      }),
    ).rejects.toThrow('database unavailable');

    expect(images.discard).toHaveBeenCalledWith('guild-icons/new.png');
  });

  it('deletes the guild for its owner and discards the icon', async () => {
    const guild = guildRecord('guild-icons/icon.png');
    members.findOne.mockResolvedValue({
      guildId: guild.id,
      userId: 'user-id',
    });
    guilds.findOne.mockResolvedValue(guild);
    guilds.delete.mockResolvedValue({ affected: 1 });

    await service.remove('user-id', guild.id);

    expect(guilds.delete).toHaveBeenCalledWith({ id: guild.id });
    expect(images.discard).toHaveBeenCalledWith('guild-icons/icon.png');
  });

  it('rejects a member who does not own the guild', async () => {
    const guild = guildRecord('guild-icons/icon.png');
    members.findOne.mockResolvedValue({
      guildId: guild.id,
      userId: 'other-id',
    });
    guilds.findOne.mockResolvedValue(guild);

    await expect(service.remove('other-id', guild.id)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(guilds.delete).not.toHaveBeenCalled();
    expect(images.discard).not.toHaveBeenCalled();
  });
});

describe('GuildsService members', () => {
  const guilds = {
    findOne: jest.fn(),
  };
  const members = {
    findOne: jest.fn(),
    delete: jest.fn(),
  };
  const manager = {
    getRepository: jest.fn(() => members),
  };
  const dataSource = {
    query: jest.fn(),
    transaction: jest.fn((work: (m: unknown) => Promise<unknown>) =>
      work(manager),
    ),
  };
  const notifications = {
    removeForMemberWith: jest.fn().mockResolvedValue(undefined),
  };

  let service: GuildsService;

  beforeEach(() => {
    jest.clearAllMocks();
    presence.onlineAmong.mockResolvedValue(new Set<string>());
    service = new GuildsService(
      dataSource as unknown as DataSource,
      guilds as unknown as Repository<Guild>,
      members as unknown as Repository<GuildMember>,
      {} as Repository<Role>,
      {} as StoredImages,
      notifications as never,
      sessions as never,
      presence as never,
      users as never,
    );
  });

  it('sorts members from the highest role to a normal member', async () => {
    members.findOne.mockResolvedValue({ guildId: 'guild-id', userId: 'owner' });
    guilds.findOne.mockResolvedValue(guildRecord(null));
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValue(Permission.ADMINISTRATOR);
    dataSource.query.mockResolvedValue([
      memberRow('member-b', 'bea', 'Bea Stone', 0),
      memberRow('member-a', 'ada', 'Ada Stone', 0),
      memberRow('owner', 'owner', 'Zara Owner', 1),
    ]);

    const list = await service.listMembers('owner', 'guild-id');

    expect(list.canManageMembers).toBe(true);
    expect(list.viewerTier).toBe('administrator');
    expect(list.ownerId).toBe('user-id');
    expect(list.online.map((member) => member.id)).toEqual(['owner']);
    expect(list.offline.map((member) => member.id)).toEqual([
      'member-a',
      'member-b',
    ]);
  });

  it('splits members by presence and keeps the order in each list', async () => {
    members.findOne.mockResolvedValue({
      guildId: 'guild-id',
      userId: 'member-b',
    });
    guilds.findOne.mockResolvedValue(guildRecord(null));
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValue(EVERYONE_PERMISSIONS);
    presence.onlineAmong.mockResolvedValue(new Set(['owner', 'member-c']));
    dataSource.query.mockResolvedValue([
      memberRow('member-c', 'cat', 'Cat Stone', 0),
      memberRow('member-b', 'bea', 'Bea Stone', 0),
      memberRow('member-a', 'ada', 'Ada Stone', 0),
      memberRow('owner', 'owner', 'Zara Owner', 1),
    ]);

    const list = await service.listMembers('member-b', 'guild-id');

    expect(presence.onlineAmong).toHaveBeenCalledWith([
      'owner',
      'member-a',
      'member-b',
      'member-c',
    ]);
    expect(list.online.map((member) => member.id)).toEqual([
      'owner',
      'member-b',
      'member-c',
    ]);
    expect(list.offline.map((member) => member.id)).toEqual(['member-a']);
  });

  it('gives each member the tier of their combined role permissions', async () => {
    members.findOne.mockResolvedValue({ guildId: 'guild-id', userId: 'owner' });
    guilds.findOne.mockResolvedValue(guildRecord(null));
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValue(Permission.ADMINISTRATOR);
    dataSource.query.mockResolvedValue([
      memberRow(
        'owner',
        'owner',
        'Zara Owner',
        1,
        String(Permission.ADMINISTRATOR | EVERYONE_PERMISSIONS),
      ),
      memberRow(
        'moderator',
        'mod',
        'Mia Mod',
        1,
        Permission.MANAGE_GUILD | EVERYONE_PERMISSIONS,
      ),
      memberRow('member-a', 'ada', 'Ada Stone', 0, EVERYONE_PERMISSIONS),
      memberRow('roleless', 'rob', 'Rob Roleless', null, null),
    ]);
    presence.onlineAmong.mockResolvedValue(
      new Set(['owner', 'moderator', 'member-a', 'roleless']),
    );

    const list = await service.listMembers('owner', 'guild-id');

    expect(list.online.map((member) => [member.id, member.tier])).toEqual([
      ['moderator', 'moderator'],
      ['owner', 'administrator'],
      ['member-a', 'member'],
      ['roleless', 'member'],
    ]);
  });

  it('hides member management from a normal member', async () => {
    members.findOne.mockResolvedValue({
      guildId: 'guild-id',
      userId: 'member-a',
    });
    guilds.findOne.mockResolvedValue(guildRecord(null));
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValue(EVERYONE_PERMISSIONS);
    dataSource.query.mockResolvedValue([
      memberRow('member-a', 'ada', 'Ada Stone', 0),
    ]);

    const list = await service.listMembers('member-a', 'guild-id');

    expect(list.canManageMembers).toBe(false);
    expect(list.viewerTier).toBe('member');
  });

  it('reports member management for MANAGE_GUILD', async () => {
    members.findOne.mockResolvedValue({
      guildId: 'guild-id',
      userId: 'manager',
    });
    guilds.findOne.mockResolvedValue(guildRecord(null));
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValue(Permission.MANAGE_GUILD);
    dataSource.query.mockResolvedValue([]);

    const list = await service.listMembers('manager', 'guild-id');

    expect(list.canManageMembers).toBe(true);
    expect(list.viewerTier).toBe('moderator');
    expect(list.online).toEqual([]);
    expect(list.offline).toEqual([]);
  });

  it('hides the guild from someone who is not a member', async () => {
    members.findOne.mockResolvedValue(null);

    await expect(
      service.listMembers('outsider', 'guild-id'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('removes a member for a guild manager', async () => {
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValue(Permission.MANAGE_GUILD);
    guilds.findOne.mockResolvedValue(guildRecord(null));
    members.findOne.mockResolvedValue({
      guildId: 'guild-id',
      userId: 'member-a',
    });

    await service.removeMember('manager', 'guild-id', 'member-a');

    expect(members.delete).toHaveBeenCalledWith({
      guildId: 'guild-id',
      userId: 'member-a',
    });
    // Their notifications from this guild go in the same transaction.
    expect(notifications.removeForMemberWith).toHaveBeenCalledWith(
      manager,
      'guild-id',
      'member-a',
    );
    // Their sockets stop following the guild's channel activity.
    expect(sessions.removeSocketsFromRoom).toHaveBeenCalledWith(
      'member-a',
      'guild:guild-id',
    );
  });

  it('rejects a normal member who tries to remove someone', async () => {
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValue(EVERYONE_PERMISSIONS);

    await expect(
      service.removeMember('member-a', 'guild-id', 'member-b'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(members.delete).not.toHaveBeenCalled();
  });

  it('rejects removal of the guild owner', async () => {
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValue(Permission.ADMINISTRATOR);
    guilds.findOne.mockResolvedValue(guildRecord(null));

    await expect(
      service.removeMember('manager', 'guild-id', 'user-id'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(members.delete).not.toHaveBeenCalled();
  });

  it('hides a missing member and a missing guild', async () => {
    jest
      .spyOn(service, 'permissionsFor')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(Permission.MANAGE_GUILD);
    guilds.findOne.mockResolvedValue(guildRecord(null));
    members.findOne.mockResolvedValue(null);

    await expect(
      service.removeMember('outsider', 'guild-id', 'member-a'),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.removeMember('manager', 'guild-id', 'missing'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(members.delete).not.toHaveBeenCalled();
  });
});

describe('GuildsService notifications', () => {
  const created = [{ id: 'notification-id' }];
  const notifications = {
    createWith: jest.fn().mockResolvedValue(created),
    publishCreated: jest.fn().mockResolvedValue(undefined),
    removeForMemberWith: jest.fn(),
  };
  const repositories = {
    member: {
      findOne: jest.fn(),
      count: jest.fn().mockResolvedValue(1),
      save: jest.fn((value: unknown) => Promise.resolve(value)),
      create: jest.fn((value: unknown) => value),
      createQueryBuilder: jest.fn(),
    },
    role: {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    },
    memberRole: {
      save: jest.fn((value: unknown) => Promise.resolve(value)),
      create: jest.fn((value: unknown) => value),
      delete: jest.fn().mockResolvedValue(undefined),
    },
    guild: { findOne: jest.fn() },
    user: { findOne: jest.fn() },
  };
  const manager = {
    getRepository: jest.fn((entity: unknown) => {
      if (entity === GuildMember) return repositories.member;
      if (entity === Role) return repositories.role;
      if (entity === MemberRole) return repositories.memberRole;
      if (entity === Guild) return repositories.guild;
      if (entity === User) return repositories.user;
      throw new Error('Unexpected repository');
    }),
  };
  const dataSource = {
    transaction: jest.fn((work: (m: unknown) => Promise<unknown>) =>
      work(manager),
    ),
  };

  let service: GuildsService;

  beforeEach(() => {
    jest.clearAllMocks();
    presence.onlineAmong.mockResolvedValue(new Set<string>());
    service = new GuildsService(
      dataSource as unknown as DataSource,
      {} as Repository<Guild>,
      {} as Repository<GuildMember>,
      {} as Repository<Role>,
      {} as StoredImages,
      notifications as never,
      sessions as never,
      presence as never,
      users as never,
    );
    repositories.guild.findOne.mockResolvedValue(guildRecord(null));
  });

  it('tells a new member they joined, after the transaction', async () => {
    repositories.member.findOne.mockResolvedValue(null);
    repositories.role.findOne.mockResolvedValue({ id: 'everyone' });

    await service.addMember('guild-id', 'ada');

    expect(notifications.createWith).toHaveBeenCalledWith(manager, [
      {
        userId: 'ada',
        type: 'guild_joined',
        guildId: 'guild-id',
        data: { guildName: 'Night Raid' },
      },
    ]);
    expect(notifications.publishCreated).toHaveBeenCalledWith(created);
  });

  it.each([
    { joined: 1, calls: 1 },
    { joined: 2, calls: 0 },
  ])(
    'sets the primary guild only for the first guild ($joined joined)',
    async ({ joined, calls }) => {
      repositories.member.findOne.mockResolvedValue(null);
      repositories.member.count.mockResolvedValueOnce(joined);
      repositories.role.findOne.mockResolvedValue({ id: 'everyone' });

      await service.addMember('guild-id', 'ada');

      expect(users.setPrimaryGuildIfUnset).toHaveBeenCalledTimes(calls);
      if (calls > 0) {
        expect(users.setPrimaryGuildIfUnset).toHaveBeenCalledWith(
          manager,
          'ada',
          'guild-id',
        );
      }
    },
  );

  it('says nothing to someone who is already a member', async () => {
    repositories.member.findOne.mockResolvedValue({
      guildId: 'guild-id',
      userId: 'ada',
    });

    await service.addMember('guild-id', 'ada');

    expect(notifications.createWith).not.toHaveBeenCalled();
    expect(notifications.publishCreated).toHaveBeenCalledWith([]);
  });

  function tierSetup(current: number): void {
    jest
      .spyOn(service, 'permissionsFor')
      .mockImplementation((userId: string) =>
        Promise.resolve(
          userId === 'owner' ? Permission.ADMINISTRATOR : current,
        ),
      );
    repositories.member.createQueryBuilder.mockReturnValue({
      setLock: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest
        .fn()
        .mockResolvedValue({ guildId: 'guild-id', userId: 'ada' }),
    });
    repositories.role.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        { id: 'mod-role', tier: 'moderator' },
        { id: 'admin-role', tier: 'administrator' },
      ]),
    });
    repositories.user.findOne.mockResolvedValue({ displayName: 'Zara Owner' });
  }

  it('tells a member who promoted them, and to what', async () => {
    tierSetup(EVERYONE_PERMISSIONS);

    await service.setMemberTier('owner', 'guild-id', 'ada', 'moderator');

    expect(notifications.createWith).toHaveBeenCalledWith(manager, [
      {
        userId: 'ada',
        type: 'role_changed',
        guildId: 'guild-id',
        actorId: 'owner',
        data: {
          guildName: 'Night Raid',
          actorName: 'Zara Owner',
          fromTier: 'member',
          toTier: 'moderator',
        },
      },
    ]);
    expect(notifications.publishCreated).toHaveBeenCalledWith(created);
  });

  it('tells a member they were demoted', async () => {
    tierSetup(Permission.MANAGE_GUILD | EVERYONE_PERMISSIONS);

    await service.setMemberTier('owner', 'guild-id', 'ada', 'member');

    expect(notifications.createWith).toHaveBeenCalledWith(manager, [
      expect.objectContaining({
        data: expect.objectContaining({
          fromTier: 'moderator',
          toTier: 'member',
        }),
      }),
    ]);
  });

  it('says nothing when the tier does not change', async () => {
    tierSetup(Permission.MANAGE_GUILD | EVERYONE_PERMISSIONS);

    await service.setMemberTier('owner', 'guild-id', 'ada', 'moderator');

    expect(notifications.createWith).not.toHaveBeenCalled();
    expect(notifications.publishCreated).toHaveBeenCalledWith([]);
  });
});

function memberRow(
  id: string,
  username: string,
  displayName: string,
  rank: number | null,
  permissions: string | number | null = EVERYONE_PERMISSIONS,
): {
  id: string;
  username: string;
  displayName: string;
  avatarKey: null;
  joinedAt: Date;
  rank: number | null;
  permissions: string | number | null;
} {
  return {
    id,
    username,
    displayName,
    avatarKey: null,
    joinedAt: new Date('2026-01-01T00:00:00.000Z'),
    rank,
    permissions,
  };
}

function guildRecord(iconKey: string | null): Guild {
  return {
    id: 'guild-id',
    name: 'Night Raid',
    description: null,
    iconKey,
    ownerId: 'user-id',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}
