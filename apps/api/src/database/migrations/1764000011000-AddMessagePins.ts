import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Any member who can send messages may pin one; a channel holds at most 50.
 * Removing a message clears its pin, so the index only covers live pins.
 */
export class AddMessagePins1764000011000 implements MigrationInterface {
  name = 'AddMessagePins1764000011000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "messages"
      ADD COLUMN "pinned_at" timestamptz,
      ADD COLUMN "pinned_by_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
      ADD CONSTRAINT "ck_messages_pinned_by"
        CHECK ("pinned_by_id" IS NULL OR "pinned_at" IS NOT NULL)
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_messages_channel_pins"
      ON "messages" ("channel_id", "pinned_at" DESC, "id" DESC)
      WHERE "pinned_at" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "idx_messages_channel_pins"');
    await queryRunner.query(`
      ALTER TABLE "messages"
      DROP CONSTRAINT "ck_messages_pinned_by",
      DROP COLUMN "pinned_by_id",
      DROP COLUMN "pinned_at"
    `);
  }
}
