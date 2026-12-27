import { BadRequestException } from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { User } from './user.entity';
import { UsersService } from './users.service';

describe('UsersService avatars', () => {
  const users = {
    findOne: jest.fn(),
    save: jest.fn(),
  };
  const images = {
    discard: jest.fn(),
    sign: jest.fn(),
  };

  let service: UsersService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new UsersService(
      users as unknown as Repository<User>,
      images as unknown as StoredImages,
    );
  });

  it('replaces the stored avatar and deletes the previous object', async () => {
    const user = userRecord('user-avatars/old.png');
    users.findOne.mockResolvedValue(user);
    users.save.mockImplementation(async (value: User) => value);

    const saved = await service.updateProfile(user.id, {
      avatarKey: 'user-avatars/new.png',
    });

    expect(saved.avatarKey).toBe('user-avatars/new.png');
    expect(images.discard).toHaveBeenCalledTimes(1);
    expect(images.discard).toHaveBeenCalledWith('user-avatars/old.png');
  });

  it('deletes a newly uploaded avatar when the profile save fails', async () => {
    users.findOne.mockResolvedValue(userRecord('user-avatars/old.png'));
    users.save.mockRejectedValue(new Error('database unavailable'));

    await expect(
      service.updateProfile('user-id', { avatarKey: 'user-avatars/new.png' }),
    ).rejects.toThrow('database unavailable');

    expect(images.discard).toHaveBeenCalledTimes(1);
    expect(images.discard).toHaveBeenCalledWith('user-avatars/new.png');
  });

  it('saves the primary guild', async () => {
    users.findOne.mockResolvedValue(userRecord(null));
    users.save.mockImplementation(async (value: User) => value);

    const saved = await service.updateProfile('user-id', {
      primaryGuildId: 'guild-id',
    });

    expect(saved.primaryGuildId).toBe('guild-id');
  });

  it('rejects a primary guild the user is not in and drops the new avatar', async () => {
    users.findOne.mockResolvedValue(userRecord(null));
    users.save.mockRejectedValue(
      new QueryFailedError(
        'UPDATE',
        [],
        Object.assign(new Error('foreign key'), { code: '23503' }),
      ),
    );

    await expect(
      service.updateProfile('user-id', {
        avatarKey: 'user-avatars/new.png',
        primaryGuildId: 'guild-id',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(images.discard).toHaveBeenCalledWith('user-avatars/new.png');
  });
});

function userRecord(avatarKey: string | null): User {
  return {
    id: 'user-id',
    username: 'member',
    email: 'member@example.com',
    displayName: 'Member',
    avatarKey,
    primaryGuildId: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
}
