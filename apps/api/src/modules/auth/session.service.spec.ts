import { UsersService } from '../users/users.service';
import { SessionService } from './session.service';
import { SessionSockets } from './session-sockets';
import { SessionStore, StoredSession } from './session-store';
import {
  hashSessionToken,
  LAST_SEEN_WRITE_INTERVAL_MS,
  SESSION_ROTATE_AFTER_MS,
  SESSION_TTL_MS,
} from './session-token';

function storedSession(overrides: Partial<StoredSession> = {}): StoredSession {
  const now = Date.now();
  return {
    id: 'session-id',
    userId: 'user-id',
    createdAt: new Date(now),
    expiresAt: new Date(now + 60_000),
    lastSeenAt: new Date(now),
    ip: null,
    userAgent: null,
    ...overrides,
  };
}

describe('SessionService', () => {
  const store = {
    create: jest.fn(),
    findByTokenHash: jest.fn(),
    touch: jest.fn(),
    findTokenHash: jest.fn(),
    delete: jest.fn(),
    listForUser: jest.fn(),
  };
  const sockets = {
    move: jest.fn(),
    disconnect: jest.fn(),
  };
  const users = {
    findById: jest.fn(),
  };
  const service = new SessionService(
    store as unknown as SessionStore,
    users as unknown as UsersService,
    sockets as unknown as SessionSockets,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    store.delete.mockImplementation(
      async (_userId: string, entries: { sessionId: string }[]) =>
        entries.map((entry) => entry.sessionId),
    );
  });

  it('issues a session keyed by the token hash, never the raw token', async () => {
    const issued = await service.issue('user-id', {
      ip: '203.0.113.7',
      userAgent: 'x'.repeat(300),
    });

    const [tokenHash, session] = store.create.mock.calls[0] as [
      string,
      StoredSession,
    ];
    expect(tokenHash).toBe(hashSessionToken(issued.token));
    expect(session).toEqual(
      expect.objectContaining({
        id: issued.id,
        userId: 'user-id',
        ip: '203.0.113.7',
        userAgent: 'x'.repeat(256),
      }),
    );
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBe(
      SESSION_TTL_MS,
    );
  });

  it('rejects a missing, expired, or orphaned session', async () => {
    store.findByTokenHash.mockResolvedValueOnce(null);
    await expect(
      service.resolve('missing', { rotate: false }),
    ).resolves.toBeNull();

    store.findByTokenHash.mockResolvedValueOnce(
      storedSession({ expiresAt: new Date(Date.now() - 1000) }),
    );
    await expect(
      service.resolve('expired', { rotate: false }),
    ).resolves.toBeNull();
    expect(users.findById).not.toHaveBeenCalled();

    store.findByTokenHash.mockResolvedValueOnce(storedSession());
    users.findById.mockResolvedValueOnce(null);
    await expect(
      service.resolve('deleted-user', { rotate: false }),
    ).resolves.toBeNull();
  });

  it('writes last seen only after the interval has passed', async () => {
    users.findById.mockResolvedValue({ id: 'user-id' });
    store.findByTokenHash.mockResolvedValueOnce(storedSession());
    await service.resolve('fresh', { rotate: true });
    expect(store.touch).not.toHaveBeenCalled();

    const stale = storedSession({
      lastSeenAt: new Date(Date.now() - LAST_SEEN_WRITE_INTERVAL_MS),
    });
    store.findByTokenHash.mockResolvedValueOnce(stale);
    await expect(service.resolve('stale', { rotate: true })).resolves.toEqual({
      user: { id: 'user-id' },
      sessionId: 'session-id',
    });
    const [tokenHash, touched] = store.touch.mock.calls[0] as [
      string,
      StoredSession,
    ];
    expect(tokenHash).toBe(hashSessionToken('stale'));
    expect(touched.lastSeenAt.getTime()).toBeGreaterThan(
      stale.lastSeenAt.getTime(),
    );
  });

  it('keeps client details and sockets when rotating a session', async () => {
    store.findByTokenHash.mockResolvedValue(
      storedSession({
        id: 'old-id',
        createdAt: new Date(Date.now() - SESSION_ROTATE_AFTER_MS),
        ip: '203.0.113.7',
        userAgent: 'Firefox',
      }),
    );
    users.findById.mockResolvedValue({ id: 'user-id' });
    const rotated = jest.fn();
    service.onRotated(rotated);

    const resolved = await service.resolve('old', { rotate: true });

    expect(store.delete).toHaveBeenCalledWith('user-id', [
      { sessionId: 'old-id', tokenHash: hashSessionToken('old') },
    ]);
    const [, created] = store.create.mock.calls[0] as [string, StoredSession];
    expect(created).toEqual(
      expect.objectContaining({ ip: '203.0.113.7', userAgent: 'Firefox' }),
    );
    expect(resolved?.sessionId).toBe(created.id);
    expect(resolved?.rotatedToken).toEqual(expect.any(String));
    expect(sockets.move).toHaveBeenCalledWith('old-id', created.id);
    expect(rotated).toHaveBeenCalledWith('user-id', 'old-id', created.id);
  });

  it('does not rotate a session another request already rotated', async () => {
    store.findByTokenHash.mockResolvedValue(
      storedSession({
        createdAt: new Date(Date.now() - SESSION_ROTATE_AFTER_MS),
      }),
    );
    users.findById.mockResolvedValue({ id: 'user-id' });
    store.delete.mockResolvedValueOnce([]);

    await expect(
      service.resolve('raced', { rotate: true }),
    ).resolves.toBeNull();
    expect(store.create).not.toHaveBeenCalled();
  });

  it('does not rotate during a socket handshake', async () => {
    store.findByTokenHash.mockResolvedValue(
      storedSession({
        createdAt: new Date(Date.now() - SESSION_ROTATE_AFTER_MS),
      }),
    );
    users.findById.mockResolvedValue({ id: 'user-id' });

    await expect(service.resolve('socket', { rotate: false })).resolves.toEqual(
      { user: { id: 'user-id' }, sessionId: 'session-id' },
    );
    expect(store.delete).not.toHaveBeenCalled();
  });

  it('revokes by token and disconnects its sockets', async () => {
    store.findByTokenHash.mockResolvedValueOnce(storedSession());

    await expect(service.revokeByToken('raw')).resolves.toEqual({
      userId: 'user-id',
      sessionId: 'session-id',
    });
    expect(store.delete).toHaveBeenCalledWith('user-id', [
      { sessionId: 'session-id', tokenHash: hashSessionToken('raw') },
    ]);
    expect(sockets.disconnect).toHaveBeenCalledWith(['session-id']);

    store.findByTokenHash.mockResolvedValueOnce(null);
    await expect(service.revokeByToken('gone')).resolves.toBeNull();
  });

  it("revokes only the user's own session by id", async () => {
    store.findTokenHash.mockResolvedValueOnce('hash-b');
    await expect(service.revokeOwn('user-id', 'other-id')).resolves.toBe(true);
    expect(store.findTokenHash).toHaveBeenCalledWith('user-id', 'other-id');
    expect(store.delete).toHaveBeenCalledWith('user-id', [
      { sessionId: 'other-id', tokenHash: 'hash-b' },
    ]);
    expect(sockets.disconnect).toHaveBeenLastCalledWith(['other-id']);

    store.findTokenHash.mockResolvedValueOnce(null);
    sockets.disconnect.mockClear();
    await expect(service.revokeOwn('user-id', 'someone-elses')).resolves.toBe(
      false,
    );
    expect(sockets.disconnect).not.toHaveBeenCalled();
  });

  it('revokes only the other sessions of the user', async () => {
    store.listForUser.mockResolvedValue([
      { tokenHash: 'hash-keep', session: storedSession({ id: 'keep-id' }) },
      { tokenHash: 'hash-a', session: storedSession({ id: 'a' }) },
      { tokenHash: 'hash-b', session: storedSession({ id: 'b' }) },
    ]);

    await expect(
      service.revokeAllExcept('user-id', 'keep-id'),
    ).resolves.toEqual(['a', 'b']);
    expect(store.delete).toHaveBeenCalledWith('user-id', [
      { sessionId: 'a', tokenHash: 'hash-a' },
      { sessionId: 'b', tokenHash: 'hash-b' },
    ]);
    expect(sockets.disconnect).not.toHaveBeenCalled();

    await expect(service.revokeAll('user-id')).resolves.toEqual([
      'keep-id',
      'a',
      'b',
    ]);
  });

  it('lists active sessions, most recently used first', async () => {
    const now = Date.now();
    store.listForUser.mockResolvedValue([
      {
        tokenHash: 'h1',
        session: storedSession({
          id: 'older',
          lastSeenAt: new Date(now - 5000),
        }),
      },
      {
        tokenHash: 'h2',
        session: storedSession({ id: 'newer', lastSeenAt: new Date(now) }),
      },
      {
        tokenHash: 'h3',
        session: storedSession({
          id: 'expired',
          expiresAt: new Date(now - 1),
        }),
      },
    ]);

    const sessions = await service.listActive('user-id');

    expect(sessions.map((session) => session.id)).toEqual(['newer', 'older']);
  });
});
