import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The guild that opens by default for each user. The key points at the
 * membership, not the guild, so it can only be a guild the user is in, and it
 * is cleared when they are removed or the guild is deleted. Existing users
 * start with the guild they joined first.
 */
export class AddPrimaryGuild1764000020000 implements MigrationInterface {
  name = 'AddPrimaryGuild1764000020000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users" ADD COLUMN "primary_guild_id" uuid
    `);
    await queryRunner.query(`
      UPDATE "users"
      SET "primary_guild_id" = "first"."guild_id"
      FROM (
        SELECT DISTINCT ON ("user_id") "user_id", "guild_id"
        FROM "guild_members"
        ORDER BY "user_id", "joined_at", "guild_id"
      ) AS "first"
      WHERE "first"."user_id" = "users"."id"
    `);
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD CONSTRAINT "fk_users_primary_guild_member"
        FOREIGN KEY ("primary_guild_id", "id")
        REFERENCES "guild_members" ("guild_id", "user_id")
        ON DELETE SET NULL ("primary_guild_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users" DROP CONSTRAINT "fk_users_primary_guild_member"
    `);
    await queryRunner.query(`
      ALTER TABLE "users" DROP COLUMN "primary_guild_id"
    `);
  }
}
