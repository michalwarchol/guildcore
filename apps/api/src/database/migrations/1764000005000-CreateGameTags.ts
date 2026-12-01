import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateGameTags1764000005000 implements MigrationInterface {
  name = 'CreateGameTags1764000005000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "game_tags" (
        "slug" varchar(64) PRIMARY KEY,
        "name" varchar(100) NOT NULL,
        "position" integer NOT NULL
      )
    `);
    await queryRunner.query(`
      INSERT INTO "game_tags" ("slug", "name", "position")
      VALUES
        ('cs2', 'Counter-Strike 2', 0),
        ('dota2', 'Dota 2', 1),
        ('leagueoflegends', 'League of Legends', 2),
        ('battlefield6', 'Battlefield 6', 3)
    `);
    await queryRunner.query(`
      UPDATE "channels"
      SET "game_tag" = NULL
      WHERE "game_tag" IS NOT NULL
        AND "game_tag" NOT IN (
          'cs2',
          'dota2',
          'leagueoflegends',
          'battlefield6'
        )
    `);
    await queryRunner.query(`
      ALTER TABLE "channels"
      ADD CONSTRAINT "fk_channels_game_tag"
      FOREIGN KEY ("game_tag")
      REFERENCES "game_tags" ("slug")
      ON UPDATE CASCADE
      ON DELETE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "channels" DROP CONSTRAINT "fk_channels_game_tag"
    `);
    await queryRunner.query('DROP TABLE "game_tags"');
  }
}
