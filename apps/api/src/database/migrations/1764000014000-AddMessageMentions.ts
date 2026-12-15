import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * One row per member mentioned in a message. `read_at` is set once the
 * member has actually seen the message, so the unread count per channel is a
 * count of rows without it. Guild and channel are copied from the message so
 * the sidebar counts need no join; channels never move between guilds.
 */
export class AddMessageMentions1764000014000 implements MigrationInterface {
  name = 'AddMessageMentions1764000014000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "message_mentions" (
        "message_id" uuid NOT NULL REFERENCES "messages"("id") ON DELETE CASCADE,
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "channel_id" uuid NOT NULL REFERENCES "channels"("id") ON DELETE CASCADE,
        "guild_id" uuid NOT NULL REFERENCES "guilds"("id") ON DELETE CASCADE,
        "message_created_at" timestamptz(3) NOT NULL,
        "read_at" timestamptz,
        CONSTRAINT "pk_message_mentions" PRIMARY KEY ("message_id", "user_id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_message_mentions_unread"
      ON "message_mentions" ("user_id", "guild_id", "channel_id", "message_created_at")
      WHERE "read_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "idx_message_mentions_unread"');
    await queryRunner.query('DROP TABLE "message_mentions"');
  }
}
