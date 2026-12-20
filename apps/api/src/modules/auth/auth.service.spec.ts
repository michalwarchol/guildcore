import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { UsersService } from '../users/users.service';
import { AuthAuditEvent } from './auth-audit-event.entity';
import { AuthCredential } from './auth-credential.entity';
import { AuthIdentity } from './auth-identity.entity';
import { AuthService } from './auth.service';
import { hashPassword, verifyPassword } from './password';
import { SessionService } from './session.service';

const noClient = { ip: null, userAgent: null };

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
    revokeAllExcept: jest.fn().mockResolvedValue([]),
    revokeOwn: jest.fn(),
    listActive: jest.fn(),
    disconnectSockets: jest.fn(),
  };
  const credentials = {
    findOne: jest.fn(),
  };
  const audits = {
    create: jest.fn((value: unknown) => value),
    save: jest.fn(),
    find: jest.fn(),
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
      {} as Repository<AuthIdentity>,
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
        noClient,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns the same login error and still verifies a hash when the email is unknown', async () => {
    users.findByEmail.mockResolvedValue(null);

    const attempt = service.login(
      { email: 'missing@michalwarchol.com', password: 'password123' },
      { ip: '127.0.0.1', userAgent: 'Firefox' },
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
        noClient,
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
      sessions.revokeAllExcept.mockResolvedValueOnce(['other-id']);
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
      expect(sessions.disconnectSockets).toHaveBeenCalledWith(['other-id']);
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

  it('starts a session with the client details after a good login', async () => {
    users.findByEmail.mockResolvedValue({ id: 'user-id' });
    credentials.findOne.mockResolvedValue({
      passwordHash: await hashPassword('password123'),
    });
    const client = { ip: '203.0.113.7', userAgent: 'Firefox' };

    await service.login(
      { email: 'ada@michalwarchol.com', password: 'password123' },
      client,
    );

    expect(sessions.issue).toHaveBeenCalledWith('user-id', client);
  });

  describe('sessions', () => {
    it('marks the current session in the list', async () => {
      const base = {
        userAgent: 'Firefox',
        ip: '203.0.113.7',
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
        lastSeenAt: new Date('2026-12-02T10:00:00.000Z'),
        expiresAt: new Date('2026-12-15T10:00:00.000Z'),
      };
      sessions.listActive.mockResolvedValue([
        { ...base, id: 'current-id' },
        { ...base, id: 'other-id' },
      ]);

      await expect(
        service.listSessions('user-id', 'current-id'),
      ).resolves.toEqual([
        expect.objectContaining({ id: 'current-id', current: true }),
        expect.objectContaining({
          id: 'other-id',
          current: false,
          lastSeenAt: '2026-12-02T10:00:00.000Z',
        }),
      ]);
    });

    it('refuses to revoke the current session', async () => {
      await expect(
        service.revokeSession('user-id', 'current-id', 'current-id', null),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(sessions.revokeOwn).not.toHaveBeenCalled();
    });

    it('reports a session that is not one of yours as not found', async () => {
      sessions.revokeOwn.mockResolvedValue(false);

      await expect(
        service.revokeSession('user-id', 'current-id', 'other-id', null),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(audits.save).not.toHaveBeenCalled();
    });

    it('revokes another session and records it', async () => {
      sessions.revokeOwn.mockResolvedValue(true);

      await service.revokeSession(
        'user-id',
        'current-id',
        'other-id',
        '127.0.0.1',
      );

      expect(sessions.revokeOwn).toHaveBeenCalledWith('user-id', 'other-id');
      expect(audits.save).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'session_revoke',
          userId: 'user-id',
        }),
      );
    });

    it('signs out other sessions and records only when some were active', async () => {
      sessions.revokeAllExcept.mockResolvedValueOnce([]);
      await service.revokeOtherSessions('user-id', 'current-id', null);
      expect(audits.save).not.toHaveBeenCalled();

      sessions.revokeAllExcept.mockResolvedValueOnce(['a', 'b']);
      await service.revokeOtherSessions('user-id', 'current-id', null);
      expect(sessions.disconnectSockets).toHaveBeenLastCalledWith(['a', 'b']);
      expect(audits.save).toHaveBeenCalledTimes(1);
    });

    it('lists recent activity newest first', async () => {
      audits.find.mockResolvedValue([
        {
          id: 'event-1',
          action: 'login_success',
          ip: '127.0.0.1',
          userId: 'user-id',
          createdAt: new Date('2026-12-02T10:00:00.000Z'),
        },
      ]);

      await expect(service.listActivity('user-id', 5)).resolves.toEqual([
        {
          id: 'event-1',
          action: 'login_success',
          ip: '127.0.0.1',
          createdAt: '2026-12-02T10:00:00.000Z',
        },
      ]);
      expect(audits.find).toHaveBeenCalledWith({
        where: { userId: 'user-id' },
        order: { createdAt: 'DESC' },
        take: 5,
      });
    });
  });
});
