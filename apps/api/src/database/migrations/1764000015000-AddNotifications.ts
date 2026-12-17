import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * In-app notifications per user. Names shown in them are copied into `data`
 * when they are created. Rows go away with their user, guild, channel, event
 * or event message; an actor who deletes their account leaves the row.
 */
export class AddNotifications1764000015000 implements MigrationInterface {
  name = 'AddNotifications1764000015000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "type" varchar(32) NOT NULL,
        "guild_id" uuid NOT NULL REFERENCES "guilds"("id") ON DELETE CASCADE,
        "channel_id" uuid REFERENCES "channels"("id") ON DELETE CASCADE,
        "message_id" uuid REFERENCES "messages"("id") ON DELETE CASCADE,
        "event_id" uuid REFERENCES "events"("id") ON DELETE CASCADE,
        "actor_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
        "data" jsonb NOT NULL,
        "created_at" timestamptz(3) NOT NULL DEFAULT now(),
        "read_at" timestamptz,
        CONSTRAINT "pk_notifications" PRIMARY KEY ("id"),
        CONSTRAINT "chk_notifications_type"
          CHECK ("type" IN ('guild_joined', 'role_changed', 'event_updated'))
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_notifications_user_created"
      ON "notifications" ("user_id", "created_at" DESC, "id" DESC)
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_notifications_unread"
      ON "notifications" ("user_id")
      WHERE "read_at" IS NULL
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_notifications_guild_user"
      ON "notifications" ("guild_id", "user_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "idx_notifications_guild_user"');
    await queryRunner.query('DROP INDEX "idx_notifications_unread"');
    await queryRunner.query('DROP INDEX "idx_notifications_user_created"');
    await queryRunner.query('DROP TABLE "notifications"');
  }
}
