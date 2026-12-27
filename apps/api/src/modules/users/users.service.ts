import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  In,
  IsNull,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { User } from './user.entity';

export interface NewProfile {
  email: string;
  username: string;
  displayName: string;
}

export interface ProfilePatch {
  displayName?: string;
  avatarKey?: string | null;
  primaryGuildId?: string;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly images: StoredImages,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.users.findOne({ where: { id } });
  }

  findByIds(ids: string[]): Promise<User[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return Promise.resolve([]);
    }
    return this.users.find({ where: { id: In(unique) } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.users.findOne({ where: { email } });
  }

  async insertProfile(
    manager: EntityManager,
    input: NewProfile,
  ): Promise<User> {
    const repository = manager.getRepository(User);
    const emailOwner = await repository.findOne({
      where: { email: input.email },
    });
    if (emailOwner) {
      throw new ConflictException('Email is already registered');
    }
    const usernameOwner = await repository.findOne({
      where: { username: input.username },
    });
    if (usernameOwner) {
      throw new ConflictException('Username is already taken');
    }
    try {
      const user = repository.create({
        email: input.email,
        username: input.username,
        displayName: input.displayName,
        avatarKey: null,
      });
      return await repository.save(user);
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }

  async updateProfile(userId: string, patch: ProfilePatch): Promise<User> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) {
      await this.discardNewImage(patch.avatarKey);
      throw new ConflictException('User no longer exists');
    }
    if (patch.displayName !== undefined) {
      user.displayName = patch.displayName;
    }
    const previousKey = user.avatarKey;
    if (patch.avatarKey !== undefined) {
      user.avatarKey = patch.avatarKey;
    }
    if (patch.primaryGuildId !== undefined) {
      user.primaryGuildId = patch.primaryGuildId;
    }
    let saved: User;
    try {
      saved = await this.users.save(user);
    } catch (error) {
      await this.discardNewImage(patch.avatarKey);
      // The key of the primary guild points at the user's membership.
      if (hasErrorCode(error, '23503')) {
        throw new BadRequestException('You are not a member of that guild');
      }
      throw error;
    }
    await this.discardReplacedImage(previousKey, patch.avatarKey);
    return saved;
  }

  /** Makes a guild the user has just joined their primary one, if none is. */
  async setPrimaryGuildIfUnset(
    manager: EntityManager,
    userId: string,
    guildId: string,
  ): Promise<void> {
    await manager
      .getRepository(User)
      .update(
        { id: userId, primaryGuildId: IsNull() },
        { primaryGuildId: guildId },
      );
  }

  async changeEmail(userId: string, email: string): Promise<User> {
    return this.changeIdentity(
      userId,
      { email },
      'Email is already registered',
    );
  }

  async changeUsername(userId: string, username: string): Promise<User> {
    return this.changeIdentity(
      userId,
      { username },
      'Username is already taken',
    );
  }

  /**
   * Deletes the user once `assertDeletable` passes. The user row is locked
   * first, so nothing can start referencing it (such as a new guild) between
   * the check and the delete. Messages and events they authored stay, with a
   * null author.
   */
  async deleteUser(
    userId: string,
    assertDeletable: (manager: EntityManager) => Promise<void>,
  ): Promise<void> {
    const avatarKey = await this.users.manager.transaction(async (manager) => {
      const repository = manager.getRepository(User);
      const user = await repository.findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) {
        throw new NotFoundException('User not found');
      }
      await assertDeletable(manager);
      await repository.delete({ id: userId });
      return user.avatarKey;
    });
    await this.discardReplacedImage(avatarKey, null);
  }

  private async changeIdentity(
    userId: string,
    patch: { email: string } | { username: string },
    conflictMessage: string,
  ): Promise<User> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const owner = await this.users.findOne({ where: patch });
    if (owner && owner.id !== userId) {
      throw new ConflictException(conflictMessage);
    }
    Object.assign(user, patch);
    try {
      return await this.users.save(user);
    } catch (error) {
      throw mapUniqueViolation(error);
    }
  }

  private async discardNewImage(key: string | null | undefined): Promise<void> {
    if (key) {
      await this.images.discard(key);
    }
  }

  private async discardReplacedImage(
    previousKey: string | null,
    nextKey: string | null | undefined,
  ): Promise<void> {
    if (nextKey === undefined || !previousKey || previousKey === nextKey) {
      return;
    }
    try {
      await this.images.discard(previousKey);
    } catch {
      // The new key is already saved. Keep it if the previous object cannot be removed.
    }
  }
}

function mapUniqueViolation(error: unknown): unknown {
  if (hasErrorCode(error, '23505')) {
    return new ConflictException('Email or username is already registered');
  }
  return error;
}

function hasErrorCode(error: unknown, code: string): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === code
  );
}
