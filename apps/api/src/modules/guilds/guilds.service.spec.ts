import { ForbiddenException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { GuildMember } from './guild-member.entity';
import { Guild } from './guild.entity';
import { GuildsService } from './guilds.service';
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
