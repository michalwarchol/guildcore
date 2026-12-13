import { MigrationInterface, QueryRunner } from 'typeorm';

const PREVIOUS_ACTIONS = [
  'register',
  'login_success',
  'login_failure',
  'logout',
  'profile_update',
];

export class AddPasswordChangeAuditAction1764000008000 implements MigrationInterface {
  name = 'AddPasswordChangeAuditAction1764000008000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await replaceActionCheck(queryRunner, [
      ...PREVIOUS_ACTIONS,
      'password_change',
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "auth_audit_events" WHERE "action" = 'password_change'
    `);
    await replaceActionCheck(queryRunner, PREVIOUS_ACTIONS);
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
