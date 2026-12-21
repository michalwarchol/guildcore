import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { SessionSockets } from './session-sockets';
import { SessionStore, StoredSession } from './session-store';
import {
  generateOpaqueToken,
  hashSessionToken,
  LAST_SEEN_WRITE_INTERVAL_MS,
  SESSION_ROTATE_AFTER_MS,
  SESSION_TTL_MS,
} from './session-token';

export interface ResolvedSession {
  user: User;
  sessionId: string;
  rotatedToken?: string;
}

/** Where a session was started from, as reported by the client. */
export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
}

export interface RevokedSession {
  userId: string;
  sessionId: string;
}

const NO_CLIENT: ClientInfo = { ip: null, userAgent: null };

export interface IssuedSession {
  id: string;
  token: string;
  expiresAt: Date;
}

export type SessionsRevokedListener = (
  userId: string,
  sessionIds: readonly string[],
) => void;
export type SessionRotatedListener = (
  userId: string,
  fromSessionId: string,
  toSessionId: string,
) => void;

@Injectable()
export class SessionService {
  private readonly revokedListeners: SessionsRevokedListener[] = [];
  private readonly rotatedListeners: SessionRotatedListener[] = [];

  constructor(
    private readonly store: SessionStore,
    private readonly users: UsersService,
    private readonly sockets: SessionSockets,
  ) {}

  /** Called with the sessions whose live connections must end. */
  onRevoked(listener: SessionsRevokedListener): void {
    this.revokedListeners.push(listener);
  }

  /** Called when a session continues under a new id. */
  onRotated(listener: SessionRotatedListener): void {
    this.rotatedListeners.push(listener);
  }

  async issue(
    userId: string,
    client: ClientInfo = NO_CLIENT,
  ): Promise<IssuedSession> {
    const token = generateOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    const session: StoredSession = {
      id: randomUUID(),
      userId,
      createdAt: now,
      expiresAt,
      lastSeenAt: now,
      ip: client.ip?.slice(0, 64) ?? null,
      userAgent: client.userAgent?.slice(0, 256) ?? null,
    };
    await this.store.create(hashSessionToken(token), session);
    return { id: session.id, token, expiresAt };
  }

  async resolve(
    rawToken: string | undefined,
    options: { rotate: boolean },
  ): Promise<ResolvedSession | null> {
    if (!rawToken) {
      return null;
    }
    const tokenHash = hashSessionToken(rawToken);
    const session = await this.store.findByTokenHash(tokenHash);
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      return null;
    }
    const user = await this.users.findById(session.userId);
    if (!user) {
      return null;
    }
    const now = new Date();
    if (
      options.rotate &&
      now.getTime() - session.createdAt.getTime() >= SESSION_ROTATE_AFTER_MS
    ) {
      const deleted = await this.store.delete(session.userId, [
        { sessionId: session.id, tokenHash },
      ]);
      if (deleted.length === 0) {
        // Another request rotated or revoked it first.
        return null;
      }
      const issued = await this.issue(user.id, {
        ip: session.ip,
        userAgent: session.userAgent,
      });
      this.sockets.move(session.id, issued.id);
      for (const listener of this.rotatedListeners) {
        listener(user.id, session.id, issued.id);
      }
      return { user, sessionId: issued.id, rotatedToken: issued.token };
    }
    if (
      now.getTime() - session.lastSeenAt.getTime() >=
      LAST_SEEN_WRITE_INTERVAL_MS
    ) {
      await this.store.touch(tokenHash, { ...session, lastSeenAt: now });
    }
    return { user, sessionId: session.id };
  }

  async revokeByToken(
    rawToken: string | undefined,
  ): Promise<RevokedSession | null> {
    if (!rawToken) {
      return null;
    }
    const tokenHash = hashSessionToken(rawToken);
    const session = await this.store.findByTokenHash(tokenHash);
    if (!session) {
      return null;
    }
    const deleted = await this.store.delete(session.userId, [
      { sessionId: session.id, tokenHash },
    ]);
    this.disconnectSockets(session.userId, deleted);
    return { userId: session.userId, sessionId: session.id };
  }

  /** Active sessions of the user, most recently used first. */
  async listActive(userId: string): Promise<StoredSession[]> {
    const now = Date.now();
    const entries = await this.store.listForUser(userId);
    return entries
      .map((entry) => entry.session)
      .filter((session) => session.expiresAt.getTime() > now)
      .sort(
        (left, right) =>
          right.lastSeenAt.getTime() - left.lastSeenAt.getTime() ||
          right.createdAt.getTime() - left.createdAt.getTime(),
      );
  }

  /** Revokes one active session, only if it belongs to the user. */
  async revokeOwn(userId: string, sessionId: string): Promise<boolean> {
    const tokenHash = await this.store.findTokenHash(userId, sessionId);
    if (!tokenHash) {
      return false;
    }
    const deleted = await this.store.delete(userId, [{ sessionId, tokenHash }]);
    this.disconnectSockets(userId, deleted);
    return deleted.length > 0;
  }

  /** Takes the user's open sockets out of a room, e.g. after losing access. */
  removeSocketsFromRoom(userId: string, room: string): void {
    this.sockets.leaveRoom(userId, room);
  }

  /** Drops the sockets, and any call, of the user's revoked sessions. */
  disconnectSockets(userId: string, sessionIds: readonly string[]): void {
    if (sessionIds.length === 0) {
      return;
    }
    this.sockets.disconnect(sessionIds);
    for (const listener of this.revokedListeners) {
      listener(userId, sessionIds);
    }
  }

  /**
   * Revokes every active session of the user except `keepSessionId` and
   * returns the ids it revoked. Call `disconnectSockets` with them.
   */
  async revokeAllExcept(
    userId: string,
    keepSessionId: string,
  ): Promise<string[]> {
    const entries = await this.store.listForUser(userId);
    return this.store.delete(
      userId,
      entries
        .filter((entry) => entry.session.id !== keepSessionId)
        .map((entry) => ({
          sessionId: entry.session.id,
          tokenHash: entry.tokenHash,
        })),
    );
  }

  /**
   * Revokes every session of the user, e.g. once the account is deleted, and
   * returns the revoked ids. Call `disconnectSockets` with them.
   */
  async revokeAll(userId: string): Promise<string[]> {
    const entries = await this.store.listForUser(userId);
    return this.store.delete(
      userId,
      entries.map((entry) => ({
        sessionId: entry.session.id,
        tokenHash: entry.tokenHash,
      })),
    );
  }
}
