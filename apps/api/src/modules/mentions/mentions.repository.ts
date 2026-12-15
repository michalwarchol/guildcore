import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { MessageMention } from './message-mention.entity';

export interface UnreadMentions {
  channelId: string;
  count: number;
  /** The earliest unread mention, to jump to. */
  oldestMessageId: string;
}

export interface UnreadForUser extends UnreadMentions {
  userId: string;
}

export interface MentionChannel {
  guildId: string;
  channelId: string;
}

@Injectable()
export class MentionsRepository {
  constructor(
    @InjectRepository(MessageMention)
    private readonly mentions: Repository<MessageMention>,
  ) {}

  forMessageWith(
    manager: EntityManager,
    messageId: string,
  ): Promise<MessageMention[]> {
    return manager.getRepository(MessageMention).find({ where: { messageId } });
  }

  async insertWith(
    manager: EntityManager,
    rows: Omit<MessageMention, 'readAt'>[],
  ): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    await manager
      .getRepository(MessageMention)
      .insert(rows.map((row) => ({ ...row, readAt: null })));
  }

  async deleteWith(
    manager: EntityManager,
    messageId: string,
    userIds: string[],
  ): Promise<void> {
    if (userIds.length === 0) {
      return;
    }
    await manager
      .getRepository(MessageMention)
      .delete({ messageId, userId: In(userIds) });
  }

  /** Marks the user's own unread mentions read; returns the channels touched. */
  async markRead(
    userId: string,
    messageIds: string[],
  ): Promise<MentionChannel[]> {
    if (messageIds.length === 0) {
      return [];
    }
    const result: unknown = await this.mentions.query(
      `
        UPDATE "message_mentions"
        SET "read_at" = now()
        WHERE "user_id" = $1
          AND "message_id" = ANY($2::uuid[])
          AND "read_at" IS NULL
        RETURNING "guild_id" AS "guildId", "channel_id" AS "channelId"
      `,
      [userId, messageIds],
    );
    // The pg driver answers an UPDATE … RETURNING with [rows, affected count].
    const rows = (
      Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result
    ) as MentionChannel[];
    const seen = new Map<string, MentionChannel>();
    for (const row of rows) {
      seen.set(row.channelId, {
        guildId: row.guildId,
        channelId: row.channelId,
      });
    }
    return [...seen.values()];
  }

  async unreadInGuild(
    userId: string,
    guildId: string,
  ): Promise<UnreadMentions[]> {
    const rows: UnreadRow[] = await this.mentions.query(
      `
        SELECT
          "channel_id" AS "channelId",
          COUNT(*) AS "count",
          (ARRAY_AGG("message_id" ORDER BY "message_created_at", "message_id"))[1]
            AS "oldestMessageId"
        FROM "message_mentions"
        WHERE "user_id" = $1 AND "guild_id" = $2 AND "read_at" IS NULL
        GROUP BY "channel_id"
      `,
      [userId, guildId],
    );
    return rows.map(toUnread);
  }

  async unreadInChannel(
    userIds: string[],
    channelId: string,
  ): Promise<UnreadForUser[]> {
    if (userIds.length === 0) {
      return [];
    }
    const rows: (UnreadRow & { userId: string })[] = await this.mentions.query(
      `
        SELECT
          "user_id" AS "userId",
          "channel_id" AS "channelId",
          COUNT(*) AS "count",
          (ARRAY_AGG("message_id" ORDER BY "message_created_at", "message_id"))[1]
            AS "oldestMessageId"
        FROM "message_mentions"
        WHERE "user_id" = ANY($1::uuid[]) AND "channel_id" = $2 AND "read_at" IS NULL
        GROUP BY "user_id", "channel_id"
      `,
      [userIds, channelId],
    );
    return rows.map((row) => ({ ...toUnread(row), userId: row.userId }));
  }
}

interface UnreadRow {
  channelId: string;
  count: string | number;
  oldestMessageId: string;
}

function toUnread(row: UnreadRow): UnreadMentions {
  return {
    channelId: row.channelId,
    count: Number(row.count),
    oldestMessageId: row.oldestMessageId,
  };
}
