import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * History cursors carry a JavaScript date, which holds milliseconds. With
 * microseconds in the column, `created_at > cursor` matched the cursor's own
 * message again, and `<` could skip messages within the same millisecond.
 * Storing milliseconds makes a cursor name its message exactly; equal times
 * are ordered by id.
 */
export class MillisecondMessageTimes1764000012000 implements MigrationInterface {
  name = 'MillisecondMessageTimes1764000012000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "messages"
      ALTER COLUMN "created_at" TYPE timestamptz(3)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "messages"
      ALTER COLUMN "created_at" TYPE timestamptz
    `);
  }
}
