import { MigrationInterface, QueryRunner } from 'typeorm';

const PREVIOUS_ACTIONS = [
  'register',
  'login_success',
  'login_failure',
  'logout',
  'profile_update',
  'password_change',
  'session_revoke',
];

/**
 * Deleting an account keeps the messages and events it authored, with a
 * null author, instead of removing them from everyone's history.
 */
export class KeepContentOfDeletedUsers1764000010000 implements MigrationInterface {
  name = 'KeepContentOfDeletedUsers1764000010000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await replaceUserReference(
      queryRunner,
      'messages',
      'author_id',
      'SET NULL',
    );
    await replaceUserReference(queryRunner, 'events', 'creator_id', 'SET NULL');
    await replaceActionCheck(queryRunner, [
      ...PREVIOUS_ACTIONS,
      'email_change',
      'username_change',
      'account_delete',
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "auth_audit_events"
      WHERE "action" IN ('email_change', 'username_change', 'account_delete')
    `);
    await replaceActionCheck(queryRunner, PREVIOUS_ACTIONS);
    await queryRunner.query(`DELETE FROM "events" WHERE "creator_id" IS NULL`);
    await queryRunner.query(`DELETE FROM "messages" WHERE "author_id" IS NULL`);
    await replaceUserReference(queryRunner, 'events', 'creator_id', 'CASCADE');
    await replaceUserReference(queryRunner, 'messages', 'author_id', 'CASCADE');
  }
}

async function replaceUserReference(
  queryRunner: QueryRunner,
  table: 'messages' | 'events',
  column: 'author_id' | 'creator_id',
  onDelete: 'SET NULL' | 'CASCADE',
): Promise<void> {
  const constraint = `${table}_${column}_fkey`;
  await queryRunner.query(
    `ALTER TABLE "${table}" DROP CONSTRAINT "${constraint}"`,
  );
  await queryRunner.query(
    `ALTER TABLE "${table}" ALTER COLUMN "${column}" ${
      onDelete === 'SET NULL' ? 'DROP NOT NULL' : 'SET NOT NULL'
    }`,
  );
  await queryRunner.query(`
    ALTER TABLE "${table}"
    ADD CONSTRAINT "${constraint}" FOREIGN KEY ("${column}")
    REFERENCES "users"("id") ON DELETE ${onDelete}
  `);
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
