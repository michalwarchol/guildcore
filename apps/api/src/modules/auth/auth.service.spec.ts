import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { UsersService } from '../users/users.service';
import { AuthAuditEvent } from './auth-audit-event.entity';
import { AuthCredential } from './auth-credential.entity';
import { AuthService } from './auth.service';
import { hashPassword, verifyPassword } from './password';
import { SessionService } from './session.service';

async function passwordHashForTest(): Promise<string> {
  return hashPassword('different-password');
}

describe('AuthService', () => {
  const users = {
    findByEmail: jest.fn(),
    insertProfile: jest.fn(),
  };
  const sessions = {
    issue: jest.fn().mockResolvedValue({
      id: 'session-id',
      token: 'raw-token',
      expiresAt: new Date('2026-12-01T00:00:00.000Z'),
    }),
    revokeAllExcept: jest.fn(),
  };
  const credentials = {
    findOne: jest.fn(),
  };
  const audits = {
    create: jest.fn((value: unknown) => value),
    save: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn(),
  };
  const images = {
    sign: jest.fn(async (key: string | null) => key),
  };

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(
      dataSource as unknown as DataSource,
      users as unknown as UsersService,
      sessions as unknown as SessionService,
      credentials as unknown as Repository<AuthCredential>,
      audits as unknown as Repository<AuthAuditEvent>,
      images as unknown as StoredImages,
    );
  });

  it('rejects a duplicate username from profile creation', async () => {
    dataSource.transaction.mockImplementation(
      async (callback: (manager: object) => Promise<unknown>) => callback({}),
    );
    users.insertProfile.mockRejectedValue(
      new ConflictException('Username is already taken'),
    );

    await expect(
      service.register(
        {
          email: 'ada@michalwarchol.com',
          username: 'ada',
          password: 'password123',
        },
        null,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns the same login error and still verifies a hash when the email is unknown', async () => {
    users.findByEmail.mockResolvedValue(null);

    const attempt = service.login(
      { email: 'missing@michalwarchol.com', password: 'password123' },
      '127.0.0.1',
    );

    await expect(attempt).rejects.toEqual(
      new UnauthorizedException('Invalid email or password'),
    );
    expect(audits.save).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'login_failure', userId: null }),
    );
    const saved = audits.save.mock.calls[0][0] as Record<string, unknown>;
    expect(JSON.stringify(saved)).not.toContain('missing@michalwarchol.com');
    expect(JSON.stringify(saved)).not.toContain('password123');
  });

  it('does not reveal whether the password was the failing field', async () => {
    users.findByEmail.mockResolvedValue({ id: 'user-id' });
    credentials.findOne.mockResolvedValue({
      passwordHash: await passwordHashForTest(),
    });

    await expect(
      service.login(
        { email: 'ada@michalwarchol.com', password: 'password123' },
        null,
      ),
    ).rejects.toEqual(new UnauthorizedException('Invalid email or password'));
  });

  describe('changePassword', () => {
    const credentialUpdate = jest.fn();
    const manager = {
      getRepository: jest.fn(() => ({ update: credentialUpdate })),
    };

    beforeEach(async () => {
      credentials.findOne.mockResolvedValue({
        userId: 'user-id',
        passwordHash: await passwordHashForTest(),
      });
      dataSource.transaction.mockImplementation(
        async (callback: (value: typeof manager) => Promise<unknown>) =>
          callback(manager),
      );
    });

    it('rejects a wrong current password without changing anything', async () => {
      await expect(
        service.changePassword(
          'user-id',
          'session-id',
          { currentPassword: 'wrong-password', newPassword: 'brand-new-pass' },
          null,
        ),
      ).rejects.toEqual(
        new BadRequestException(['currentPassword is incorrect']),
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(sessions.revokeAllExcept).not.toHaveBeenCalled();
      expect(audits.save).not.toHaveBeenCalled();
    });

    it('rejects a new password equal to the current one', async () => {
      await expect(
        service.changePassword(
          'user-id',
          'session-id',
          {
            currentPassword: 'different-password',
            newPassword: 'different-password',
          },
          null,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('stores a new hash, revokes other sessions and records an audit event', async () => {
      await service.changePassword(
        'user-id',
        'session-id',
        {
          currentPassword: 'different-password',
          newPassword: 'brand-new-pass',
        },
        '127.0.0.1',
      );

      const [where, patch] = credentialUpdate.mock.calls[0] as [
        unknown,
        { passwordHash: string },
      ];
      expect(where).toEqual({ userId: 'user-id' });
      await expect(
        verifyPassword(patch.passwordHash, 'brand-new-pass'),
      ).resolves.toBe(true);
      expect(sessions.revokeAllExcept).toHaveBeenCalledWith(
        'user-id',
        'session-id',
        manager,
      );
      expect(audits.save).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'password_change',
          userId: 'user-id',
          ip: '127.0.0.1',
        }),
      );
      expect(JSON.stringify(audits.save.mock.calls)).not.toContain(
        'brand-new-pass',
      );
    });
  });
});
