import { In, IsNull, Not, Repository } from 'typeorm';
import { UsersService } from '../users/users.service';
import { Session } from './session.entity';
import { SessionService } from './session.service';
import { SessionSockets } from './session-sockets';
import { hashSessionToken } from './session-token';

describe('SessionService', () => {
  const sessions = {
    findOne: jest.fn(),
    save: jest.fn(async (value: Session) => value),
    create: jest.fn((value: Partial<Session>) => value),
    update: jest.fn(async () => ({ affected: 2 })),
    find: jest.fn(),
  };
  const sockets = {
    move: jest.fn(),
    disconnect: jest.fn(),
  };
  const users = {
    findById: jest.fn(),
  };
  const service = new SessionService(
    sessions as unknown as Repository<Session>,
    users as unknown as UsersService,
    sockets as unknown as SessionSockets,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects an expired or revoked session', async () => {
    sessions.findOne.mockResolvedValueOnce({
      sessionHash: hashSessionToken('expired'),
      expiresAt: new Date(Date.now() - 1000),
      revokedAt: null,
      userId: 'user-id',
    });
    sessions.findOne.mockResolvedValueOnce({
      sessionHash: hashSessionToken('revoked'),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: new Date(),
      userId: 'user-id',
    });

    await expect(
      service.resolve('expired', { rotate: false }),
    ).resolves.toBeNull();
    await expect(
      service.resolve('revoked', { rotate: false }),
    ).resolves.toBeNull();
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('revokes only the other active sessions of the user', async () => {
    sessions.find.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);

    await expect(
      service.revokeAllExcept('user-id', 'keep-id'),
    ).resolves.toEqual(['a', 'b']);

    const [{ where }] = sessions.find.mock.calls[0] as unknown as [
      { where: Record<string, unknown> },
    ];
    expect(where.userId).toBe('user-id');
    expect(where.id).toEqual(Not('keep-id'));
    expect(where.revokedAt).toEqual(IsNull());
    const [updateWhere, patch] = sessions.update.mock.calls[0] as unknown as [
      Record<string, unknown>,
      { revokedAt: Date },
    ];
    expect(updateWhere.id).toEqual(In(['a', 'b']));
    expect(patch.revokedAt).toBeInstanceOf(Date);
    expect(sockets.disconnect).not.toHaveBeenCalled();
  });

  it('skips the update when no other session is active', async () => {
    sessions.find.mockResolvedValue([]);

    await expect(
      service.revokeAllExcept('user-id', 'keep-id'),
    ).resolves.toEqual([]);
    expect(sessions.update).not.toHaveBeenCalled();
  });

  it('stores trimmed client details on a new session', async () => {
    await service.issue('user-id', {
      ip: '203.0.113.7',
      userAgent: 'x'.repeat(300),
    });

    expect(sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ip: '203.0.113.7',
        userAgent: 'x'.repeat(256),
      }),
    );
  });

  it('keeps client details and sockets when rotating a session', async () => {
    sessions.findOne.mockResolvedValue({
      id: 'old-id',
      sessionHash: hashSessionToken('old'),
      userId: 'user-id',
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      lastSeenAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      ip: '203.0.113.7',
      userAgent: 'Firefox',
    });
    users.findById.mockResolvedValue({ id: 'user-id' });
    sessions.save.mockImplementation(async (value: Session) => {
      value.id ??= 'new-id';
      return value;
    });

    const resolved = await service.resolve('old', { rotate: true });

    expect(resolved?.sessionId).toBe('new-id');
    expect(sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({ ip: '203.0.113.7', userAgent: 'Firefox' }),
    );
    expect(sockets.move).toHaveBeenCalledWith('old-id', 'new-id');
  });

  it('disconnects sockets when a session is revoked', async () => {
    sessions.findOne.mockResolvedValue({
      id: 'session-id',
      userId: 'user-id',
      revokedAt: null,
    });

    await expect(service.revokeByToken('raw')).resolves.toEqual({
      userId: 'user-id',
      sessionId: 'session-id',
    });
    expect(sockets.disconnect).toHaveBeenCalledWith(['session-id']);

    sessions.update.mockResolvedValueOnce({ affected: 1 });
    await expect(service.revokeOwn('user-id', 'other-id')).resolves.toBe(true);
    expect(sessions.update).toHaveBeenLastCalledWith(
      { id: 'other-id', userId: 'user-id', revokedAt: IsNull() },
      { revokedAt: expect.any(Date) },
    );
    expect(sockets.disconnect).toHaveBeenLastCalledWith(['other-id']);
  });

  it('does not touch sockets when nothing was revoked', async () => {
    sessions.update.mockResolvedValueOnce({ affected: 0 });

    await expect(service.revokeOwn('user-id', 'missing')).resolves.toBe(false);
    expect(sockets.disconnect).not.toHaveBeenCalled();
  });
});
