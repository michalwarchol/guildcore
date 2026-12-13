import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEvents1764000007000 implements MigrationInterface {
  name = 'CreateEvents1764000007000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "events" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "guild_id" uuid NOT NULL REFERENCES "guilds"("id") ON DELETE CASCADE,
        "channel_id" uuid NOT NULL REFERENCES "channels"("id") ON DELETE CASCADE,
        "creator_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "message_id" uuid REFERENCES "messages"("id") ON DELETE SET NULL,
        "name" varchar(100) NOT NULL,
        "description" varchar(1000) NOT NULL DEFAULT '',
        "starts_at" timestamptz NOT NULL,
        "duration_minutes" int NOT NULL,
        "ends_at" timestamptz NOT NULL,
        "max_slots" int NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "ck_events_duration" CHECK ("duration_minutes" BETWEEN 15 AND 1440),
        CONSTRAINT "ck_events_max_slots" CHECK ("max_slots" BETWEEN 1 AND 100),
        CONSTRAINT "ck_events_ends_after_start" CHECK ("ends_at" > "starts_at")
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_events_message_id"
      ON "events" ("message_id")
      WHERE "message_id" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_events_guild_upcoming"
      ON "events" ("guild_id", "ends_at", "starts_at")
    `);
    await queryRunner.query(`
      CREATE TABLE "event_participants" (
        "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE CASCADE,
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "joined_at" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("event_id", "user_id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_event_participants_user"
      ON "event_participants" ("user_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "event_participants"');
    await queryRunner.query('DROP TABLE "events"');
  }
}
