import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ReadMarker } from './read-marker.entity';

export interface MarkerPosition {
  lastReadAt: Date;
  lastReadMessageId: string;
}

export interface ChannelReadRow {
  channelId: string;
  /** The newest message that is not deleted; null in an empty channel. */
  lastMessageId: string | null;
  lastMessageAt: Date | null;
  /** The user's marker, or their join time when they have none yet. */
  lastReadAt: Date;
  /** Null when the join time stands in for a marker. */
  lastReadMessageId: string | null;
}

/**
 * Moves a marker forward only: an older position (a stale tab, a retry that
 * arrives late) leaves the row as it is and returns nothing.
 */
const ADVANCE_CONFLICT = `
  ON CONFLICT ("user_id", "channel_id") DO UPDATE
  SET "last_read_at" = EXCLUDED."last_read_at",
      "last_read_message_id" = EXCLUDED."last_read_message_id",
      "updated_at" = now()
  WHERE (EXCLUDED."last_read_at", EXCLUDED."last_read_message_id")
      > ("read_markers"."last_read_at", "read_markers"."last_read_message_id")
  RETURNING "last_read_at" AS "lastReadAt",
            "last_read_message_id" AS "lastReadMessageId"
`;

@Injectable()
export class ReadStateRepository {
  constructor(
    @InjectRepository(ReadMarker)
    private readonly markers: Repository<ReadMarker>,
  ) {}

  /**
   * Every text channel of the guild with its newest message and the user's
   * read position, in one query: one index probe per channel for the newest
   * message. A marker older than the user's join time (left and rejoined)
   * gives way to the join time.
   */
  async forGuild(userId: string, guildId: string): Promise<ChannelReadRow[]> {
    const rows: RawChannelReadRow[] = await this.markers.query(
      `
        SELECT
          c."id" AS "channelId",
          last."id" AS "lastMessageId",
          last."created_at" AS "lastMessageAt",
          CASE WHEN rm."last_read_at" >= gm."joined_at"
            THEN rm."last_read_at" ELSE gm."joined_at" END AS "lastReadAt",
          CASE WHEN rm."last_read_at" >= gm."joined_at"
            THEN rm."last_read_message_id" END AS "lastReadMessageId"
        FROM "channels" c
        JOIN "guild_members" gm
          ON gm."guild_id" = c."guild_id" AND gm."user_id" = $1
        LEFT JOIN "read_markers" rm
          ON rm."user_id" = $1 AND rm."channel_id" = c."id"
        LEFT JOIN LATERAL (
          SELECT m."id", m."created_at"
          FROM "messages" m
          WHERE m."channel_id" = c."id" AND m."deleted_at" IS NULL
          ORDER BY m."created_at" DESC, m."id" DESC
          LIMIT 1
        ) last ON true
        WHERE c."guild_id" = $2 AND c."type" = 'text'
      `,
      [userId, guildId],
    );
    return rows.map((row) => ({
      channelId: row.channelId,
      lastMessageId: row.lastMessageId,
      lastMessageAt: toDate(row.lastMessageAt),
      lastReadAt: toDate(row.lastReadAt) ?? new Date(0),
      lastReadMessageId: row.lastReadMessageId,
    }));
  }

  /**
   * Moves the user's marker to a message the caller already holds, inside
   * the caller's transaction. Returns the new position, or null when the
   * marker was already at or past it.
   */
  async advanceWith(
    manager: EntityManager,
    userId: string,
    channelId: string,
    message: { id: string; createdAt: Date },
  ): Promise<MarkerPosition | null> {
    const result: unknown = await manager.query(
      `
        INSERT INTO "read_markers"
          ("user_id", "channel_id", "last_read_at", "last_read_message_id")
        VALUES ($1, $2, $3, $4)
        ${ADVANCE_CONFLICT}
      `,
      [userId, channelId, message.createdAt, message.id],
    );
    return firstPosition(result);
  }

  /**
   * Moves the user's marker to a message of the channel, reading the
   * message's time from the database rather than trusting the client. A
   * message of another channel, or none at all, changes nothing. A deleted
   * message still counts: it holds its place in the history.
   */
  async advanceToMessage(
    userId: string,
    channelId: string,
    messageId: string,
  ): Promise<MarkerPosition | null> {
    const result: unknown = await this.markers.query(
      `
        INSERT INTO "read_markers"
          ("user_id", "channel_id", "last_read_at", "last_read_message_id")
        SELECT $1, m."channel_id", m."created_at", m."id"
        FROM "messages" m
        WHERE m."id" = $3 AND m."channel_id" = $2
        ${ADVANCE_CONFLICT}
      `,
      [userId, channelId, messageId],
    );
    return firstPosition(result);
  }

  async messageInChannel(
    channelId: string,
    messageId: string,
  ): Promise<boolean> {
    const rows: unknown[] = await this.markers.query(
      `SELECT 1 FROM "messages" WHERE "id" = $1 AND "channel_id" = $2`,
      [messageId, channelId],
    );
    return rows.length > 0;
  }
}

interface RawChannelReadRow {
  channelId: string;
  lastMessageId: string | null;
  lastMessageAt: Date | string | null;
  lastReadAt: Date | string | null;
  lastReadMessageId: string | null;
}

function toDate(value: Date | string | null): Date | null {
  if (value === null) {
    return null;
  }
  return value instanceof Date ? value : new Date(value);
}

function firstPosition(result: unknown): MarkerPosition | null {
  // The pg driver may answer an INSERT … RETURNING with [rows, affected count].
  const rows = (
    Array.isArray(result) && Array.isArray(result[0]) ? result[0] : result
  ) as { lastReadAt: Date | string; lastReadMessageId: string }[];
  const [row] = Array.isArray(rows) ? rows : [];
  if (!row) {
    return null;
  }
  return {
    lastReadAt: toDate(row.lastReadAt) ?? new Date(0),
    lastReadMessageId: row.lastReadMessageId,
  };
}
