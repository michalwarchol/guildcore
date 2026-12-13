import { MigrationInterface, QueryRunner } from 'typeorm';

const PREVIOUS_ACTIONS = [
  'register',
  'login_success',
  'login_failure',
  'logout',
  'profile_update',
  'password_change',
];

export class AddSessionClientInfo1764000009000 implements MigrationInterface {
  name = 'AddSessionClientInfo1764000009000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "sessions"
      ADD COLUMN "user_agent" varchar(256),
      ADD COLUMN "ip" varchar(64)
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_auth_audit_events_user_created"
      ON "auth_audit_events" ("user_id", "created_at")
    `);
    await replaceActionCheck(queryRunner, [
      ...PREVIOUS_ACTIONS,
      'session_revoke',
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "auth_audit_events" WHERE "action" = 'session_revoke'
    `);
    await replaceActionCheck(queryRunner, PREVIOUS_ACTIONS);
    await queryRunner.query(`
      DROP INDEX IF EXISTS "idx_auth_audit_events_user_created"
    `);
    await queryRunner.query(`
      ALTER TABLE "sessions"
      DROP COLUMN "ip",
      DROP COLUMN "user_agent"
    `);
  }
}

async function replaceActionCheck(
  queryRunner: QueryRunner,
  actions: string[],
): Promise<void> {
  const list = actions.map((action) => `'${action}'`).join(', ');
  await queryRunner.query(`
    ALTER TABLE "auth_audit_events"
    DROP CONSTRAINT "ck_auth_audit_events_action"
  `);
  await queryRunner.query(`
    ALTER TABLE "auth_audit_events"
    ADD CONSTRAINT "ck_auth_audit_events_action" CHECK ("action" IN (${list}))
  `);
}
