import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, MoreThan, Not, Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { Session } from './session.entity';
import { SessionSockets } from './session-sockets';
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

@Injectable()
export class SessionService {
  constructor(
    @InjectRepository(Session)
    private readonly sessions: Repository<Session>,
    private readonly users: UsersService,
    private readonly sockets: SessionSockets,
  ) {}

  async issue(
    userId: string,
    client: ClientInfo = NO_CLIENT,
  ): Promise<IssuedSession> {
    const token = generateOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    const session = await this.sessions.save(
      this.sessions.create({
        sessionHash: hashSessionToken(token),
        userId,
        expiresAt,
        revokedAt: null,
        lastSeenAt: now,
        ip: client.ip?.slice(0, 64) ?? null,
        userAgent: client.userAgent?.slice(0, 256) ?? null,
      }),
    );
    return { id: session.id, token, expiresAt };
  }

  async resolve(
    rawToken: string | undefined,
    options: { rotate: boolean },
  ): Promise<ResolvedSession | null> {
    if (!rawToken) {
      return null;
    }
    const session = await this.sessions.findOne({
      where: { sessionHash: hashSessionToken(rawToken) },
    });
    if (!session || !this.isActive(session)) {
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
      session.revokedAt = now;
      await this.sessions.save(session);
      const issued = await this.issue(user.id, {
        ip: session.ip,
        userAgent: session.userAgent,
      });
      this.sockets.move(session.id, issued.id);
      return { user, sessionId: issued.id, rotatedToken: issued.token };
    }
    if (
      now.getTime() - session.lastSeenAt.getTime() >=
      LAST_SEEN_WRITE_INTERVAL_MS
    ) {
      session.lastSeenAt = now;
      await this.sessions.save(session);
    }
    return { user, sessionId: session.id };
  }

  async revokeByToken(
    rawToken: string | undefined,
  ): Promise<RevokedSession | null> {
    if (!rawToken) {
      return null;
    }
    const session = await this.sessions.findOne({
      where: { sessionHash: hashSessionToken(rawToken) },
    });
    if (!session) {
      return null;
    }
    if (!session.revokedAt) {
      session.revokedAt = new Date();
      await this.sessions.save(session);
      this.sockets.disconnect([session.id]);
    }
    return { userId: session.userId, sessionId: session.id };
  }

  /** Active sessions of the user, most recently used first. */
  listActive(userId: string): Promise<Session[]> {
    return this.sessions.find({
      where: { userId, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      order: { lastSeenAt: 'DESC', createdAt: 'DESC' },
    });
  }

  /** Revokes one active session, only if it belongs to the user. */
  async revokeOwn(userId: string, sessionId: string): Promise<boolean> {
    const result = await this.sessions.update(
      { id: sessionId, userId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    const revoked = (result.affected ?? 0) > 0;
    if (revoked) {
      this.sockets.disconnect([sessionId]);
    }
    return revoked;
  }

  /** Takes the user's open sockets out of a room, e.g. after losing access. */
  removeSocketsFromRoom(userId: string, room: string): void {
    this.sockets.leaveRoom(userId, room);
  }

  /** Drops the sockets of sessions revoked inside a caller's transaction. */
  disconnectSockets(sessionIds: readonly string[]): void {
    this.sockets.disconnect(sessionIds);
  }

  /**
   * Revokes every active session of the user except `keepSessionId` and
   * returns the ids it revoked. Call `disconnectSockets` with them once the
   * transaction commits.
   */
  async revokeAllExcept(
    userId: string,
    keepSessionId: string,
    manager?: EntityManager,
  ): Promise<string[]> {
    const repository = manager?.getRepository(Session) ?? this.sessions;
    const others = await repository.find({
      select: { id: true },
      where: { userId, id: Not(keepSessionId), revokedAt: IsNull() },
    });
    const ids = others.map((session) => session.id);
    if (ids.length > 0) {
      await repository.update(
        { id: In(ids), revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
    }
    return ids;
  }

  private isActive(session: Session): boolean {
    return (
      session.revokedAt === null && session.expiresAt.getTime() > Date.now()
    );
  }
}
