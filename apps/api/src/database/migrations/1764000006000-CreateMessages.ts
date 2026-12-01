import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMessages1764000006000 implements MigrationInterface {
  name = 'CreateMessages1764000006000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "messages" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "channel_id" uuid NOT NULL REFERENCES "channels"("id") ON DELETE CASCADE,
        "author_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "client_message_id" uuid,
        "kind" varchar(16) NOT NULL DEFAULT 'user',
        "parts" jsonb NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "edited_at" timestamptz,
        "deleted_at" timestamptz,
        CONSTRAINT "ck_messages_kind" CHECK ("kind" IN ('user')),
        CONSTRAINT "ck_messages_parts_array" CHECK (jsonb_typeof("parts") = 'array')
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_messages_author_client_id"
      ON "messages" ("author_id", "client_message_id")
      WHERE "client_message_id" IS NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_messages_channel_history"
      ON "messages" ("channel_id", "created_at" DESC, "id" DESC)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "messages"');
  }
}
