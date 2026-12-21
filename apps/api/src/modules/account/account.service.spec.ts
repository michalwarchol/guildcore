import { BadRequestException, ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { AuthService } from '../auth/auth.service';
import { SessionService } from '../auth/session.service';
import { GuildsService } from '../guilds/guilds.service';
import { UsersService } from '../users/users.service';
import { AccountService } from './account.service';

describe('AccountService', () => {
  const manager = {} as EntityManager;
  const auth = {
    assertPassword: jest.fn(),
    recordEvent: jest.fn(),
  };
  const sessions = {
    revokeAll: jest.fn(),
    disconnectSockets: jest.fn(),
  };
  const users = {
    changeEmail: jest.fn(),
    changeUsername: jest.fn(),
    deleteUser: jest.fn(
      async (
        _userId: string,
        assertDeletable: (value: EntityManager) => Promise<void>,
      ) => assertDeletable(manager),
    ),
  };
  const guilds = {
    namesOwnedBy: jest.fn(),
  };
  const images = {
    sign: jest.fn(async () => null),
  };
  const service = new AccountService(
    auth as unknown as AuthService,
    sessions as unknown as SessionService,
    users as unknown as UsersService,
    guilds as unknown as GuildsService,
    images as unknown as StoredImages,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    auth.assertPassword.mockResolvedValue({});
    sessions.revokeAll.mockResolvedValue(['a', 'b']);
    guilds.namesOwnedBy.mockResolvedValue([]);
  });

  it('does not change the email when the password is wrong', async () => {
    auth.assertPassword.mockRejectedValue(
      new BadRequestException(['currentPassword is incorrect']),
    );

    await expect(
      service.changeEmail('user-id', 'new@example.com', 'wrong', null),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.changeEmail).not.toHaveBeenCalled();
    expect(auth.recordEvent).not.toHaveBeenCalled();
  });

  it('changes the username and records it', async () => {
    users.changeUsername.mockResolvedValue({
      id: 'user-id',
      username: 'rowan_new',
      email: 'rowan@example.com',
      displayName: 'Rowan',
      avatarKey: null,
    });

    const response = await service.changeUsername(
      'user-id',
      'rowan_new',
      'password123',
      '127.0.0.1',
    );

    expect(response.username).toBe('rowan_new');
    expect(auth.recordEvent).toHaveBeenCalledWith(
      'username_change',
      'user-id',
      '127.0.0.1',
    );
  });

  it('refuses to delete an owner and names the guilds', async () => {
    guilds.namesOwnedBy.mockResolvedValue(['Ashen Keep', 'Northwatch']);

    await expect(
      service.deleteAccount('user-id', 'password123', null),
    ).rejects.toEqual(
      new ConflictException(
        'Delete the guilds you own first: Ashen Keep, Northwatch',
      ),
    );
    expect(guilds.namesOwnedBy).toHaveBeenCalledWith('user-id', manager);
    expect(sessions.revokeAll).not.toHaveBeenCalled();
    expect(sessions.disconnectSockets).not.toHaveBeenCalled();
    expect(auth.recordEvent).not.toHaveBeenCalled();
  });

  it('deletes the user, revokes their sessions and records an anonymous event', async () => {
    await service.deleteAccount('user-id', 'password123', '127.0.0.1');

    expect(users.deleteUser).toHaveBeenCalledWith(
      'user-id',
      expect.any(Function),
    );
    expect(sessions.revokeAll).toHaveBeenCalledWith('user-id');
    expect(sessions.disconnectSockets).toHaveBeenCalledWith('user-id', [
      'a',
      'b',
    ]);
    expect(auth.recordEvent).toHaveBeenCalledWith(
      'account_delete',
      null,
      '127.0.0.1',
    );
  });

  it('checks the password before touching anything', async () => {
    auth.assertPassword.mockRejectedValue(new BadRequestException());

    await expect(
      service.deleteAccount('user-id', 'wrong', null),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(users.deleteUser).not.toHaveBeenCalled();
  });
});
