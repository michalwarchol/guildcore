import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { toUserResponse, UserResponseDto } from '../users/user.dto';
import { UsersService } from '../users/users.service';
import { AuthAuditAction, AuthAuditEvent } from './auth-audit-event.entity';
import { AuthCredential } from './auth-credential.entity';
import { AuthIdentity } from './auth-identity.entity';
import {
  ChangePasswordRequestDto,
  LoginRequestDto,
  RegisterRequestDto,
} from './auth.dto';
import { hashPassword, verifyPassword } from './password';
import { ClientInfo, IssuedSession, SessionService } from './session.service';
import {
  ACTIVITY_DEFAULT_LIMIT,
  AuthActivityResponseDto,
  SessionResponseDto,
  toActivityResponse,
  toSessionResponse,
} from './sessions.dto';

const INVALID_LOGIN = 'Invalid email or password';

export interface AuthenticatedUser {
  profile: UserResponseDto;
  session: IssuedSession;
}

@Injectable()
export class AuthService {
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly sessions: SessionService,
    @InjectRepository(AuthCredential)
    private readonly credentials: Repository<AuthCredential>,
    @InjectRepository(AuthAuditEvent)
    private readonly audits: Repository<AuthAuditEvent>,
    private readonly images: StoredImages,
    @InjectRepository(AuthIdentity)
    private readonly identities: Repository<AuthIdentity>,
  ) {
    this.dummyHash = hashPassword('not-a-real-password');
  }

  async register(
    input: RegisterRequestDto,
    client: ClientInfo,
  ): Promise<AuthenticatedUser> {
    const passwordHash = await hashPassword(input.password);
    const displayName = input.displayName?.trim() || input.username;
    try {
      const user = await this.dataSource.transaction(async (manager) => {
        const created = await this.users.insertProfile(manager, {
          email: input.email,
          username: input.username,
          displayName,
        });
        await manager.getRepository(AuthCredential).save({
          userId: created.id,
          passwordHash,
        });
        return created;
      });
      await this.record('register', user.id, client.ip);
      const session = await this.sessions.issue(user.id, client);
      return { profile: await toUserResponse(user, this.images), session };
    } catch (error) {
      if (error instanceof ConflictException) {
        throw error;
      }
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email or username is already registered');
      }
      throw error;
    }
  }

  async login(
    input: LoginRequestDto,
    client: ClientInfo,
  ): Promise<AuthenticatedUser> {
    const user = await this.users.findByEmail(input.email);
    const credential = user
      ? await this.credentials.findOne({ where: { userId: user.id } })
      : null;
    const hash = credential?.passwordHash ?? (await this.dummyHash);
    const passwordMatches = await verifyPassword(hash, input.password);
    if (!user || !credential || !passwordMatches) {
      await this.record('login_failure', user?.id ?? null, client.ip);
      throw new UnauthorizedException(INVALID_LOGIN);
    }
    await this.record('login_success', user.id, client.ip);
    const session = await this.sessions.issue(user.id, client);
    return { profile: await toUserResponse(user, this.images), session };
  }

  async logout(rawToken: string | undefined, ip: string | null): Promise<void> {
    const revoked = await this.sessions.revokeByToken(rawToken);
    if (revoked) {
      await this.record('logout', revoked.userId, ip);
    }
  }

  /** The user an external identity is linked to, if any. */
  async findUserIdByIdentity(
    provider: string,
    providerUserId: string,
  ): Promise<string | null> {
    const identity = await this.identities.findOne({
      select: { userId: true },
      where: { provider, providerUserId },
    });
    return identity?.userId ?? null;
  }

  /**
   * Links an external identity inside the caller's transaction. Throws a
   * conflict when the identity belongs to someone, or the user already has
   * one from this provider.
   */
  async insertIdentity(
    manager: EntityManager,
    userId: string,
    provider: string,
    providerUserId: string,
  ): Promise<void> {
    try {
      await manager
        .getRepository(AuthIdentity)
        .insert({ userId, provider, providerUserId });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Identity is already linked');
      }
      throw error;
    }
  }

  /** Removes the user's identity from `provider`; false if there was none. */
  async deleteIdentity(
    manager: EntityManager,
    userId: string,
    provider: string,
  ): Promise<boolean> {
    const result = await manager
      .getRepository(AuthIdentity)
      .delete({ userId, provider });
    return (result.affected ?? 0) > 0;
  }

  /** Starts a session for a user proven by a linked external identity. */
  async signInWithIdentity(
    userId: string,
    action: AuthAuditAction,
    client: ClientInfo,
  ): Promise<AuthenticatedUser> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    await this.record(action, user.id, client.ip);
    const session = await this.sessions.issue(user.id, client);
    return { profile: await toUserResponse(user, this.images), session };
  }

  /** Throws a field error unless `password` is the user's current one. */
  async assertPassword(
    userId: string,
    password: string,
  ): Promise<AuthCredential> {
    const credential = await this.credentials.findOne({ where: { userId } });
    if (
      !credential ||
      !(await verifyPassword(credential.passwordHash, password))
    ) {
      throw new BadRequestException(['currentPassword is incorrect']);
    }
    return credential;
  }

  /** Records an account security event for the activity list. */
  async recordEvent(
    action: AuthAuditAction,
    userId: string | null,
    ip: string | null,
  ): Promise<void> {
    await this.record(action, userId, ip);
  }

  /**
   * Replaces the password and signs out every other session, keeping the
   * session that made the request.
   */
  async changePassword(
    userId: string,
    currentSessionId: string,
    input: ChangePasswordRequestDto,
    ip: string | null,
  ): Promise<void> {
    const credential = await this.assertPassword(userId, input.currentPassword);
    if (await verifyPassword(credential.passwordHash, input.newPassword)) {
      throw new BadRequestException([
        'newPassword must differ from the current password',
      ]);
    }
    const passwordHash = await hashPassword(input.newPassword);
    const revokedIds = await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(AuthCredential)
        .update({ userId }, { passwordHash });
      return this.sessions.revokeAllExcept(userId, currentSessionId, manager);
    });
    this.sessions.disconnectSockets(revokedIds);
    await this.record('password_change', userId, ip);
  }

  async listSessions(
    userId: string,
    currentSessionId: string,
  ): Promise<SessionResponseDto[]> {
    const sessions = await this.sessions.listActive(userId);
    return sessions.map((session) =>
      toSessionResponse(session, currentSessionId),
    );
  }

  /** Signs out one other session. The current one must use logout. */
  async revokeSession(
    userId: string,
    currentSessionId: string,
    sessionId: string,
    ip: string | null,
  ): Promise<void> {
    if (sessionId === currentSessionId) {
      throw new BadRequestException('Use logout to end the current session');
    }
    if (!(await this.sessions.revokeOwn(userId, sessionId))) {
      throw new NotFoundException('Session not found');
    }
    await this.record('session_revoke', userId, ip);
  }

  /** Signs out every session except the current one. */
  async revokeOtherSessions(
    userId: string,
    currentSessionId: string,
    ip: string | null,
  ): Promise<void> {
    const revokedIds = await this.sessions.revokeAllExcept(
      userId,
      currentSessionId,
    );
    this.sessions.disconnectSockets(revokedIds);
    if (revokedIds.length > 0) {
      await this.record('session_revoke', userId, ip);
    }
  }

  async listActivity(
    userId: string,
    limit = ACTIVITY_DEFAULT_LIMIT,
  ): Promise<AuthActivityResponseDto[]> {
    const events = await this.audits.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
    return events.map(toActivityResponse);
  }

  async recordProfileUpdate(userId: string, ip: string | null): Promise<void> {
    await this.record('profile_update', userId, ip);
  }

  private async record(
    action: AuthAuditAction,
    userId: string | null,
    ip: string | null,
  ): Promise<void> {
    await this.audits.save(
      this.audits.create({
        action,
        userId,
        ip: ip ? ip.slice(0, 64) : null,
      }),
    );
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === '23505'
  );
}
