import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { GuildMember } from './guild-member.entity';
import { Guild } from './guild.entity';
import { GuildsService } from './guilds.service';
import { EVERYONE_PERMISSIONS, Permission } from './permissions';
import { Role } from './role.entity';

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

  let service: GuildsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new GuildsService(
      dataSource as unknown as DataSource,
      guilds as unknown as Repository<Guild>,
      members as unknown as Repository<GuildMember>,
      {} as Repository<Role>,
      images as unknown as StoredImages,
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
  const dataSource = {
    query: jest.fn(),
  };

  let service: GuildsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new GuildsService(
      dataSource as unknown as DataSource,
      guilds as unknown as Repository<Guild>,
      members as unknown as Repository<GuildMember>,
      {} as Repository<Role>,
      {} as StoredImages,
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
    expect(list.members.map((member) => member.id)).toEqual([
      'owner',
      'member-a',
      'member-b',
    ]);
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

    const list = await service.listMembers('owner', 'guild-id');

    expect(list.members.map((member) => [member.id, member.tier])).toEqual([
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
    expect(list.members).toEqual([]);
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
