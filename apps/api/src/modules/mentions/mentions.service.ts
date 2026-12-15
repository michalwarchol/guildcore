import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { GuildsService } from '../guilds/guilds.service';
import { Permission, hasPermission } from '../guilds/permissions';
import { MentionBroadcaster } from './mention-broadcaster';
import { parseMentionIds, textOfParts } from './mention-tokens';
import type { UnreadMentionsResponseDto } from './mention.dto';
import { MentionsRepository } from './mentions.repository';

/** What the mentions of a message are worked out from. */
export interface MentionSource {
  id: string;
  channelId: string;
  authorId: string | null;
  createdAt: Date;
  deletedAt: Date | null;
  parts: unknown;
}

export interface MentionTarget {
  id: string;
  guildId: string;
}

@Injectable()
export class MentionsService {
  private readonly logger = new Logger(MentionsService.name);

  constructor(
    private readonly guilds: GuildsService,
    private readonly mentions: MentionsRepository,
    private readonly broadcaster: MentionBroadcaster,
  ) {}

  /**
   * Brings the mention rows of a message in line with its text, inside the
   * caller's transaction. New mentions start unread; mentions the text still
   * holds keep their read state. Authors never count as mentioned, and only
   * members who can view the channel are recorded. Returns the users whose
   * unread count may have changed: pass them to publishCounts() after commit.
   */
  async syncWith(
    manager: EntityManager,
    message: MentionSource,
    channel: MentionTarget,
  ): Promise<string[]> {
    const parsed = message.deletedAt
      ? []
      : parseMentionIds(textOfParts(message.parts)).filter(
          (id) => id !== message.authorId,
        );
    const wanted = new Set(
      await this.guilds.membersWith(
        channel.guildId,
        parsed,
        Permission.VIEW_CHANNEL,
        manager,
      ),
    );
    const existing = await this.mentions.forMessageWith(manager, message.id);
    const have = new Set(existing.map((row) => row.userId));
    const added = [...wanted].filter((id) => !have.has(id));
    const removed = existing.filter((row) => !wanted.has(row.userId));
    await this.mentions.insertWith(
      manager,
      added.map((userId) => ({
        messageId: message.id,
        userId,
        channelId: message.channelId,
        guildId: channel.guildId,
        messageCreatedAt: message.createdAt,
      })),
    );
    await this.mentions.deleteWith(
      manager,
      message.id,
      removed.map((row) => row.userId),
    );
    // A read mention that goes away leaves the count as it was.
    return [
      ...added,
      ...removed.filter((row) => row.readAt === null).map((row) => row.userId),
    ];
  }

  /**
   * Pushes the current count for the channel to each user. A failure is
   * logged, not thrown: the write it follows has already committed, and
   * clients reload counts when they reconnect.
   */
  async publishCounts(
    userIds: readonly string[],
    channel: MentionTarget,
  ): Promise<void> {
    if (userIds.length === 0) {
      return;
    }
    try {
      const unique = [...new Set(userIds)];
      const rows = await this.mentions.unreadInChannel(unique, channel.id);
      const byUser = new Map(rows.map((row) => [row.userId, row]));
      for (const userId of unique) {
        const row = byUser.get(userId);
        this.broadcaster.count(userId, {
          guildId: channel.guildId,
          channelId: channel.id,
          count: row?.count ?? 0,
          oldestMessageId: row?.oldestMessageId ?? null,
        });
      }
    } catch {
      this.logger.warn('Could not publish mention counts');
    }
  }

  async unreadForGuild(
    userId: string,
    guildId: string,
  ): Promise<UnreadMentionsResponseDto> {
    const granted = await this.guilds.permissionsFor(userId, guildId);
    if (granted === null) {
      throw new NotFoundException('Guild not found');
    }
    if (!hasPermission(granted, Permission.VIEW_CHANNEL)) {
      throw new ForbiddenException('Missing permission');
    }
    return { channels: await this.mentions.unreadInGuild(userId, guildId) };
  }

  /**
   * Marks mentions of the caller in these messages read. Ids that are not
   * the caller's unread mentions change nothing, so retries are safe.
   */
  async markRead(userId: string, messageIds: string[]): Promise<void> {
    const unique = [...new Set(messageIds.map((id) => id.toLowerCase()))];
    const channels = await this.mentions.markRead(userId, unique);
    await Promise.all(
      channels.map((channel) =>
        this.publishCounts([userId], {
          id: channel.channelId,
          guildId: channel.guildId,
        }),
      ),
    );
  }
}
