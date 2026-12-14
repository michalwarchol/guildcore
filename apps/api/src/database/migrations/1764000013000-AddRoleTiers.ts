import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Marks the roles that grant a member tier, so tier changes know which
 * assignments to swap. Every guild gets a Moderator role (MANAGE_GUILD)
 * between Everyone and Administrator.
 */
export class AddRoleTiers1764000013000 implements MigrationInterface {
  name = 'AddRoleTiers1764000013000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "roles"
      ADD COLUMN "tier" varchar(20),
      ADD CONSTRAINT "ck_roles_tier"
        CHECK ("tier" IS NULL OR "tier" IN ('administrator', 'moderator'))
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_roles_guild_tier"
      ON "roles" ("guild_id", "tier")
      WHERE "tier" IS NOT NULL
    `);
    await queryRunner.query(`
      UPDATE "roles" AS "role"
      SET "tier" = 'administrator', "position" = 2
      WHERE "role"."id" = (
        SELECT "candidate"."id"
        FROM "roles" AS "candidate"
        WHERE "candidate"."guild_id" = "role"."guild_id"
          AND "candidate"."is_default" = false
          AND "candidate"."name" = 'Administrator'
          AND "candidate"."permissions" = 1
        ORDER BY "candidate"."position" ASC, "candidate"."id" ASC
        LIMIT 1
      )
    `);
    await queryRunner.query(`
      INSERT INTO "roles" ("guild_id", "name", "permissions", "position", "is_default", "tier")
      SELECT "guild"."id", 'Moderator', 2, 1, false, 'moderator'
      FROM "guilds" AS "guild"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "roles" WHERE "tier" = 'moderator'`);
    await queryRunner.query(`
      UPDATE "roles" SET "position" = 1 WHERE "tier" = 'administrator'
    `);
    await queryRunner.query('DROP INDEX "uq_roles_guild_tier"');
    await queryRunner.query(`
      ALTER TABLE "roles"
      DROP CONSTRAINT "ck_roles_tier",
      DROP COLUMN "tier"
    `);
  }
}
