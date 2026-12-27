import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { SessionService } from '../auth/session.service';
import type { Notification } from '../notifications/notification.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { PresenceService } from '../presence/presence.service';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { GuildMember } from './guild-member.entity';
import { Guild } from './guild.entity';
import { guildRoom } from './guild-room';
import { MemberRole } from './member-role.entity';
import {
  EVERYONE_PERMISSIONS,
  Permission,
  TIER_PERMISSIONS,
  type MemberTier,
  canAssignTier,
  canManageMembers,
  hasPermission,
  memberTier,
} from './permissions';
import { Role } from './role.entity';

export interface GuildWrite {
  name: string;
  description?: string | null;
  iconKey?: string | null;
}

export interface GuildPatch {
  name?: string;
  description?: string | null;
  iconKey?: string | null;
}

export interface ListedGuildMember {
  id: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  joinedAt: Date;
  tier: MemberTier;
}

export interface GuildMemberList {
  ownerId: string;
  canManageMembers: boolean;
  viewerTier: MemberTier;
  online: ListedGuildMember[];
  offline: ListedGuildMember[];
}

interface MemberQueryRow {
  id: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  joinedAt: Date | string;
  rank: string | number | null;
  permissions: string | number | null;
}

interface RankedMember extends ListedGuildMember {
  rank: number | null;
}

export type MemberRemovedListener = (guildId: string, userId: string) => void;
export type GuildDeletedListener = (guildId: string) => void;

@Injectable()
export class GuildsService {
  private readonly memberRemovedListeners: MemberRemovedListener[] = [];
  private readonly deletedListeners: GuildDeletedListener[] = [];

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Guild)
    private readonly guilds: Repository<Guild>,
    @InjectRepository(GuildMember)
    private readonly members: Repository<GuildMember>,
    @InjectRepository(Role)
    private readonly roles: Repository<Role>,
    private readonly images: StoredImages,
    private readonly notifications: NotificationsService,
    private readonly sessions: SessionService,
    private readonly presence: PresenceService,
    private readonly users: UsersService,
  ) {}

  /** Called once a member has been removed, for modules that hold access. */
  onMemberRemoved(listener: MemberRemovedListener): void {
    this.memberRemovedListeners.push(listener);
  }

  /** Called once a guild and everything in it has been deleted. */
  onDeleted(listener: GuildDeletedListener): void {
    this.deletedListeners.push(listener);
  }

  /** Names of the guilds the user owns, read with `manager` when given. */
  async namesOwnedBy(
    userId: string,
    manager?: EntityManager,
  ): Promise<string[]> {
    const repository = manager?.getRepository(Guild) ?? this.guilds;
    const owned = await repository.find({
      select: { name: true },
      where: { ownerId: userId },
      order: { name: 'ASC' },
    });
    return owned.map((guild) => guild.name);
  }

  async create(ownerId: string, input: GuildWrite): Promise<Guild> {
    try {
      return await this.insertGuild(ownerId, input);
    } catch (error) {
      await this.discardNewImage(input.iconKey);
      throw error;
    }
  }

  private async insertGuild(
    ownerId: string,
    input: GuildWrite,
  ): Promise<Guild> {
    return this.dataSource.transaction(async (manager) => {
      const guild = await manager.getRepository(Guild).save(
        manager.getRepository(Guild).create({
          name: input.name,
          description: input.description ?? null,
          iconKey: input.iconKey ?? null,
          ownerId,
        }),
      );
      await manager.getRepository(GuildMember).save(
        manager.getRepository(GuildMember).create({
          guildId: guild.id,
          userId: ownerId,
          nickname: null,
        }),
      );
      await this.adoptFirstGuild(manager, ownerId, guild.id);
      const everyone = await manager.getRepository(Role).save(
        manager.getRepository(Role).create({
          guildId: guild.id,
          name: 'Everyone',
          permissions: EVERYONE_PERMISSIONS,
          position: 0,
          isDefault: true,
          tier: null,
        }),
      );
      const [, administrator] = await manager.getRepository(Role).save([
        manager.getRepository(Role).create({
          guildId: guild.id,
          name: 'Moderator',
          permissions: TIER_PERMISSIONS.moderator,
          position: 1,
          isDefault: false,
          tier: 'moderator',
        }),
        manager.getRepository(Role).create({
          guildId: guild.id,
          name: 'Administrator',
          permissions: TIER_PERMISSIONS.administrator,
          position: 2,
          isDefault: false,
          tier: 'administrator',
        }),
      ]);
      await manager.getRepository(MemberRole).save([
        manager.getRepository(MemberRole).create({
          guildId: guild.id,
          userId: ownerId,
          roleId: everyone.id,
        }),
        manager.getRepository(MemberRole).create({
          guildId: guild.id,
          userId: ownerId,
          roleId: administrator.id,
        }),
      ]);
      return guild;
    });
  }

  async listForUser(userId: string): Promise<Guild[]> {
    return this.guilds
      .createQueryBuilder('guild')
      .innerJoin(
        GuildMember,
        'member',
        'member.guild_id = guild.id AND member.user_id = :userId',
        { userId },
      )
      .orderBy('guild.name', 'ASC')
      .addOrderBy('guild.id', 'ASC')
      .getMany();
  }

  /** Ids of every guild the user belongs to, in no particular order. */
  async guildIdsForUser(userId: string): Promise<string[]> {
    const rows = await this.members.find({
      select: { guildId: true },
      where: { userId },
    });
    return rows.map((row) => row.guildId);
  }

  /** Whether the two users are members of at least one guild together. */
  async sharesGuild(userId: string, otherUserId: string): Promise<boolean> {
    if (userId === otherUserId) {
      return true;
    }
    return this.members
      .createQueryBuilder('member')
      .innerJoin(
        GuildMember,
        'other',
        'other.guild_id = member.guild_id AND other.user_id = :otherUserId',
        { otherUserId },
      )
      .where('member.user_id = :userId', { userId })
      .getExists();
  }

  /** Ids of the guild's members; throws not found unless `userId` is one. */
  async memberIds(userId: string, guildId: string): Promise<string[]> {
    await this.getForMember(userId, guildId);
    const rows = await this.members.find({
      select: { userId: true },
      where: { guildId },
    });
    return rows.map((row) => row.userId);
  }

  async getForMember(
    userId: string,
    guildId: string,
  ): Promise<{ guild: Guild; member: GuildMember }> {
    const member = await this.members.findOne({
      where: { guildId, userId },
    });
    if (!member) {
      throw new NotFoundException('Guild not found');
    }
    const guild = await this.guilds.findOne({ where: { id: guildId } });
    if (!guild) {
      throw new NotFoundException('Guild not found');
    }
    return { guild, member };
  }

  async update(
    userId: string,
    guildId: string,
    patch: GuildPatch,
  ): Promise<Guild> {
    await this.assertPermission(userId, guildId, Permission.MANAGE_GUILD);
    const guild = await this.guilds.findOne({ where: { id: guildId } });
    if (!guild) {
      throw new NotFoundException('Guild not found');
    }
    if (patch.name !== undefined) {
      guild.name = patch.name;
    }
    if (patch.description !== undefined) {
      guild.description = patch.description;
    }
    const previousKey = guild.iconKey;
    if (patch.iconKey !== undefined) {
      guild.iconKey = patch.iconKey;
    }
    let saved: Guild;
    try {
      saved = await this.guilds.save(guild);
    } catch (error) {
      await this.discardNewImage(patch.iconKey);
      throw error;
    }
    await this.discardReplacedImage(previousKey, patch.iconKey);
    return saved;
  }

  async listMembers(userId: string, guildId: string): Promise<GuildMemberList> {
    const { guild } = await this.getForMember(userId, guildId);
    const granted = await this.permissionsFor(userId, guildId);
    if (granted === null) {
      throw new NotFoundException('Guild not found');
    }
    const members = await this.memberRows(guildId);
    const connected = await this.presence.onlineAmong(
      members.map((member) => member.id),
    );
    // The caller is here, even if their socket has not registered yet.
    connected.add(userId);
    return {
      ownerId: guild.ownerId,
      canManageMembers: canManageMembers(granted),
      viewerTier: memberTier(granted),
      online: members.filter((member) => connected.has(member.id)),
      offline: members.filter((member) => !connected.has(member.id)),
    };
  }

  async removeMember(
    actorId: string,
    guildId: string,
    targetUserId: string,
  ): Promise<void> {
    const granted = await this.permissionsFor(actorId, guildId);
    if (granted === null) {
      throw new NotFoundException('Guild not found');
    }
    if (!canManageMembers(granted)) {
      throw new ForbiddenException('Missing permission');
    }
    const guild = await this.guilds.findOne({ where: { id: guildId } });
    if (!guild) {
      throw new NotFoundException('Guild not found');
    }
    if (guild.ownerId === targetUserId) {
      throw new ForbiddenException('The guild owner cannot be removed');
    }
    const target = await this.members.findOne({
      where: { guildId, userId: targetUserId },
    });
    if (!target) {
      throw new NotFoundException('Member not found');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(GuildMember)
        .delete({ guildId, userId: targetUserId });
      await this.notifications.removeForMemberWith(
        manager,
        guildId,
        targetUserId,
      );
    });
    // Their open sidebar must stop hearing about the guild's channels.
    this.sessions.removeSocketsFromRoom(targetUserId, guildRoom(guildId));
    for (const listener of this.memberRemovedListeners) {
      listener(guildId, targetUserId);
    }
  }

  /**
   * Moves a member to `tier` by swapping their tier role. Their default role
   * and any other roles stay as they are.
   */
  async setMemberTier(
    actorId: string,
    guildId: string,
    targetUserId: string,
    tier: MemberTier,
  ): Promise<void> {
    const created = await this.dataSource.transaction(async (manager) => {
      const granted = await this.permissionsFor(actorId, guildId, manager);
      if (granted === null) {
        throw new NotFoundException('Guild not found');
      }
      if (actorId === targetUserId) {
        throw new ForbiddenException('You cannot change your own role');
      }
      const guild = await manager
        .getRepository(Guild)
        .findOne({ where: { id: guildId } });
      if (!guild) {
        throw new NotFoundException('Guild not found');
      }
      if (guild.ownerId === targetUserId) {
        throw new ForbiddenException("The guild owner's role cannot change");
      }
      const target = await manager
        .getRepository(GuildMember)
        .createQueryBuilder('member')
        .setLock('pessimistic_write')
        .where('member.guild_id = :guildId AND member.user_id = :userId', {
          guildId,
          userId: targetUserId,
        })
        .getOne();
      if (!target) {
        throw new NotFoundException('Member not found');
      }
      const current = memberTier(
        (await this.permissionsFor(targetUserId, guildId, manager)) ?? 0,
      );
      if (!canAssignTier(memberTier(granted), current, tier)) {
        throw new ForbiddenException('Missing permission');
      }
      if (current === tier) {
        return [];
      }
      const tierRoles = await manager
        .getRepository(Role)
        .createQueryBuilder('role')
        .where('role.guild_id = :guildId AND role.tier IS NOT NULL', {
          guildId,
        })
        .getMany();
      const assignments = manager.getRepository(MemberRole);
      for (const role of tierRoles) {
        await assignments.delete({
          guildId,
          userId: targetUserId,
          roleId: role.id,
        });
      }
      if (tier !== 'member') {
        const role = tierRoles.find((candidate) => candidate.tier === tier);
        if (!role) {
          throw new InternalServerErrorException(`Guild has no ${tier} role`);
        }
        await assignments.save(
          assignments.create({
            guildId,
            userId: targetUserId,
            roleId: role.id,
          }),
        );
      }
      const actor = await manager
        .getRepository(User)
        .findOne({ select: { displayName: true }, where: { id: actorId } });
      return this.notifications.createWith(manager, [
        {
          userId: targetUserId,
          type: 'role_changed',
          guildId,
          actorId,
          data: {
            guildName: guild.name,
            actorName: actor?.displayName ?? 'Someone',
            fromTier: current,
            toTier: tier,
          },
        },
      ]);
    });
    await this.notifications.publishCreated(created);
  }

  private async memberRows(guildId: string): Promise<ListedGuildMember[]> {
    const rows: MemberQueryRow[] = await this.dataSource.query(
      `
        SELECT
          "user"."id" AS "id",
          "user"."username" AS "username",
          "user"."display_name" AS "displayName",
          "user"."avatar_key" AS "avatarKey",
          "member"."joined_at" AS "joinedAt",
          MAX("role"."position") AS "rank",
          BIT_OR("role"."permissions") AS "permissions"
        FROM "guild_members" AS "member"
        INNER JOIN "users" AS "user" ON "user"."id" = "member"."user_id"
        LEFT JOIN "member_roles" AS "assignment"
          ON "assignment"."guild_id" = "member"."guild_id"
          AND "assignment"."user_id" = "member"."user_id"
        LEFT JOIN "roles" AS "role"
          ON "role"."id" = "assignment"."role_id"
          AND "role"."guild_id" = "assignment"."guild_id"
        WHERE "member"."guild_id" = $1
        GROUP BY
          "user"."id",
          "user"."username",
          "user"."display_name",
          "user"."avatar_key",
          "member"."guild_id",
          "member"."user_id",
          "member"."joined_at"
        ORDER BY
          MAX("role"."position") DESC NULLS LAST,
          "user"."display_name" ASC,
          "user"."username" ASC,
          "user"."id" ASC
      `,
      [guildId],
    );
    return rows
      .map((row) => ({
        id: row.id,
        username: row.username,
        displayName: row.displayName,
        avatarKey: row.avatarKey,
        joinedAt:
          row.joinedAt instanceof Date ? row.joinedAt : new Date(row.joinedAt),
        rank:
          row.rank === null || row.rank === undefined ? null : Number(row.rank),
        tier: memberTier(Number(row.permissions ?? 0)),
      }))
      .sort(compareMembers)
      .map((member) => ({
        id: member.id,
        username: member.username,
        displayName: member.displayName,
        avatarKey: member.avatarKey,
        joinedAt: member.joinedAt,
        tier: member.tier,
      }));
  }

  async remove(userId: string, guildId: string): Promise<void> {
    const { guild } = await this.getForMember(userId, guildId);
    if (guild.ownerId !== userId) {
      throw new ForbiddenException('Missing permission');
    }
    await this.guilds.delete({ id: guild.id });
    for (const listener of this.deletedListeners) {
      listener(guild.id);
    }
    if (!guild.iconKey) {
      return;
    }
    try {
      await this.images.discard(guild.iconKey);
    } catch {
      // The guild row is already gone. Keep going if the object cannot be removed.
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

  async permissionsFor(
    userId: string,
    guildId: string,
    manager?: EntityManager,
  ): Promise<number | null> {
    const members = manager?.getRepository(GuildMember) ?? this.members;
    const member = await members.findOne({
      where: { guildId, userId },
    });
    if (!member) {
      return null;
    }
    const roles = await (manager?.getRepository(Role) ?? this.roles)
      .createQueryBuilder('role')
      .innerJoin(
        MemberRole,
        'assignment',
        'assignment.role_id = role.id AND assignment.guild_id = role.guild_id AND assignment.user_id = :userId',
        { userId },
      )
      .where('role.guild_id = :guildId', { guildId })
      .getMany();
    return roles.reduce((granted, role) => granted | role.permissions, 0);
  }

  /**
   * The members among `userIds` whose roles grant `required`, in one query.
   * Users who are not members of the guild are left out.
   */
  async membersWith(
    guildId: string,
    userIds: readonly string[],
    required: number,
    manager?: EntityManager,
  ): Promise<string[]> {
    if (userIds.length === 0) {
      return [];
    }
    const rows: { userId: string; permissions: string | number | null }[] =
      await (manager ?? this.dataSource.manager).query(
        `
          SELECT
            "member"."user_id" AS "userId",
            BIT_OR("role"."permissions") AS "permissions"
          FROM "guild_members" AS "member"
          LEFT JOIN "member_roles" AS "assignment"
            ON "assignment"."guild_id" = "member"."guild_id"
            AND "assignment"."user_id" = "member"."user_id"
          LEFT JOIN "roles" AS "role"
            ON "role"."id" = "assignment"."role_id"
            AND "role"."guild_id" = "assignment"."guild_id"
          WHERE "member"."guild_id" = $1 AND "member"."user_id" = ANY($2::uuid[])
          GROUP BY "member"."user_id"
        `,
        [guildId, [...userIds]],
      );
    return rows
      .filter((row) => hasPermission(Number(row.permissions ?? 0), required))
      .map((row) => row.userId);
  }

  async assertPermission(
    userId: string,
    guildId: string,
    required: number,
  ): Promise<void> {
    const granted = await this.permissionsFor(userId, guildId);
    if (granted === null) {
      throw new NotFoundException('Guild not found');
    }
    if (!hasPermission(granted, required)) {
      throw new ForbiddenException('Missing permission');
    }
  }

  /**
   * Makes the guild the user's primary one when it is their only guild. Call
   * it once the membership is saved, in the same transaction.
   */
  private async adoptFirstGuild(
    manager: EntityManager,
    userId: string,
    guildId: string,
  ): Promise<void> {
    const joined = await manager
      .getRepository(GuildMember)
      .count({ where: { userId } });
    if (joined === 1) {
      await this.users.setPrimaryGuildIfUnset(manager, userId, guildId);
    }
  }

  /** Adds the user once; a new member is told they joined. */
  async addMember(guildId: string, userId: string): Promise<GuildMember> {
    try {
      const { member, created } = await this.dataSource.transaction<{
        member: GuildMember;
        created: Notification[];
      }>(async (manager) => {
        const members = manager.getRepository(GuildMember);
        const existing = await members.findOne({ where: { guildId, userId } });
        if (existing) {
          return { member: existing, created: [] };
        }
        const everyone = await manager.getRepository(Role).findOne({
          where: { guildId, isDefault: true },
        });
        if (!everyone) {
          throw new InternalServerErrorException('Guild has no default role');
        }
        const member = await members.save(
          members.create({
            guildId,
            userId,
            nickname: null,
          }),
        );
        await this.adoptFirstGuild(manager, userId, guildId);
        await manager.getRepository(MemberRole).save(
          manager.getRepository(MemberRole).create({
            guildId,
            userId,
            roleId: everyone.id,
          }),
        );
        const guild = await manager
          .getRepository(Guild)
          .findOne({ select: { name: true }, where: { id: guildId } });
        const created = await this.notifications.createWith(manager, [
          {
            userId,
            type: 'guild_joined',
            guildId,
            data: { guildName: guild?.name ?? '' },
          },
        ]);
        return { member, created };
      });
      await this.notifications.publishCreated(created);
      return member;
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const existing = await this.members.findOne({
        where: { guildId, userId },
      });
      if (!existing) {
        throw error;
      }
      return existing;
    }
  }
}

function compareMembers(left: RankedMember, right: RankedMember): number {
  const leftRank = left.rank ?? Number.NEGATIVE_INFINITY;
  const rightRank = right.rank ?? Number.NEGATIVE_INFINITY;
  if (leftRank !== rightRank) {
    return rightRank - leftRank;
  }
  const byName = left.displayName.localeCompare(right.displayName);
  if (byName !== 0) {
    return byName;
  }
  const byUsername = left.username.localeCompare(right.username);
  if (byUsername !== 0) {
    return byUsername;
  }
  return left.id.localeCompare(right.id);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === '23505'
  );
}
