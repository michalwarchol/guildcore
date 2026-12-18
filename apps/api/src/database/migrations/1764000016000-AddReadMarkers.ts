import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * How far each user has read a text channel. Rows are written only when a
 * user reads (or posts in) a channel; without one, the member's join time
 * stands in. The position is the message's `(created_at, id)`, the order
 * history is kept in, so it is compared, never matched: deleting the marked
 * or the newest message cannot make a channel look unread. The message id
 * has no foreign key, as the marked message may be deleted later.
 */
export class AddReadMarkers1764000016000 implements MigrationInterface {
  name = 'AddReadMarkers1764000016000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "read_markers" (
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "channel_id" uuid NOT NULL REFERENCES "channels"("id") ON DELETE CASCADE,
        "last_read_at" timestamptz(3) NOT NULL,
        "last_read_message_id" uuid NOT NULL,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_read_markers" PRIMARY KEY ("user_id", "channel_id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "read_markers"');
  }
}
