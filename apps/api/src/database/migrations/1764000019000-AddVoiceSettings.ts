import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * How each user transmits in voice calls. A row is written on the first save;
 * without one the defaults apply. `voice_key` is a `KeyboardEvent.code`: the
 * physical key, whatever the keyboard layout.
 */
export class AddVoiceSettings1764000019000 implements MigrationInterface {
  name = 'AddVoiceSettings1764000019000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "voice_settings" (
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "input_mode" varchar(32) NOT NULL DEFAULT 'voice_activity',
        "voice_key" varchar(32),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_voice_settings" PRIMARY KEY ("user_id"),
        CONSTRAINT "chk_voice_settings_input_mode"
          CHECK ("input_mode" IN ('voice_activity', 'push_to_talk'))
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "voice_settings"');
  }
}
