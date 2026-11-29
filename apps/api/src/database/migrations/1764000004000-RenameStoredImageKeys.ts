import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameStoredImageKeys1764000004000 implements MigrationInterface {
  name = 'RenameStoredImageKeys1764000004000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "guilds"
      SET "icon_url" = NULL
      WHERE "icon_url" LIKE 'http%'
    `);
    await queryRunner.query(`
      ALTER TABLE "guilds" RENAME COLUMN "icon_url" TO "icon_key"
    `);
    await queryRunner.query(`
      UPDATE "users"
      SET "avatar_url" = NULL
      WHERE "avatar_url" LIKE 'http%'
    `);
    await queryRunner.query(`
      ALTER TABLE "users" RENAME COLUMN "avatar_url" TO "avatar_key"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users" RENAME COLUMN "avatar_key" TO "avatar_url"
    `);
    await queryRunner.query(`
      ALTER TABLE "guilds" RENAME COLUMN "icon_key" TO "icon_url"
    `);
  }
}
