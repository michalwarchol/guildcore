import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Sessions now live in Redis (see `SessionStore`), so the table goes away and
 * everyone signs in again once. A Steam link intent keeps its session id as a
 * plain value: the callback compares it with the session that comes back.
 */
export class MoveSessionsToRedis1764000018000 implements MigrationInterface {
  name = 'MoveSessionsToRedis1764000018000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const constraints = (await queryRunner.query(`
      SELECT "conname"
      FROM "pg_constraint"
      WHERE "conrelid" = 'steam_auth_intents'::regclass
        AND "confrelid" = 'sessions'::regclass
        AND "contype" = 'f'
    `)) as { conname: string }[];
    for (const { conname } of constraints) {
      await queryRunner.query(
        `ALTER TABLE "steam_auth_intents" DROP CONSTRAINT "${conname}"`,
      );
    }
    await queryRunner.query('DROP INDEX IF EXISTS "idx_sessions_user_expires"');
    await queryRunner.query('DROP TABLE "sessions"');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "sessions" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "session_hash" varchar(64) NOT NULL,
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "expires_at" timestamptz NOT NULL,
        "revoked_at" timestamptz,
        "last_seen_at" timestamptz NOT NULL DEFAULT now(),
        "user_agent" varchar(256),
        "ip" varchar(64),
        CONSTRAINT "uq_sessions_session_hash" UNIQUE ("session_hash")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_sessions_user_expires"
      ON "sessions" ("user_id", "expires_at")
    `);
    // Their sessions are in Redis and cannot satisfy the foreign key.
    await queryRunner.query(
      'DELETE FROM "steam_auth_intents" WHERE "session_id" IS NOT NULL',
    );
    await queryRunner.query(`
      ALTER TABLE "steam_auth_intents"
      ADD CONSTRAINT "steam_auth_intents_session_id_fkey"
      FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE
    `);
  }
}
