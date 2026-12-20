import { MigrationInterface, QueryRunner } from 'typeorm';

const ACTIONS_BEFORE = [
  'register',
  'login_success',
  'login_failure',
  'logout',
  'profile_update',
  'password_change',
  'session_revoke',
  'email_change',
  'username_change',
  'account_delete',
];

const ACTIONS_AFTER = [
  ...ACTIONS_BEFORE,
  'steam_link',
  'steam_unlink',
  'steam_login',
];

/**
 * Steam account linking and sign-in. A Steam OpenID round trip has no state
 * parameter, so each one starts with a one-time intent whose token is kept in
 * an HttpOnly cookie and stored here only as a hash. Profile and library data
 * from the Steam Web API are a cache, refreshed on demand.
 */
export class AddSteamIntegration1764000017000 implements MigrationInterface {
  name = 'AddSteamIntegration1764000017000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "steam_auth_intents" (
        "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "token_hash" text NOT NULL,
        "purpose" varchar(16) NOT NULL,
        "user_id" uuid REFERENCES "users"("id") ON DELETE CASCADE,
        "session_id" uuid REFERENCES "sessions"("id") ON DELETE CASCADE,
        "invite_token" text,
        "expires_at" timestamptz NOT NULL,
        "consumed_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "uq_steam_auth_intents_token_hash" UNIQUE ("token_hash"),
        CONSTRAINT "ck_steam_auth_intents_purpose" CHECK ("purpose" IN ('link', 'login')),
        CONSTRAINT "ck_steam_auth_intents_link_owner" CHECK (
          "purpose" <> 'link' OR ("user_id" IS NOT NULL AND "session_id" IS NOT NULL)
        )
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_steam_auth_intents_expires_at"
      ON "steam_auth_intents" ("expires_at")
    `);
    await queryRunner.query(`
      ALTER TABLE "auth_identities"
      ADD CONSTRAINT "uq_auth_identities_user_provider" UNIQUE ("user_id", "provider")
    `);
    await queryRunner.query(`
      ALTER TABLE "steam_profiles"
      ADD COLUMN "show_on_profile" boolean NOT NULL DEFAULT true,
      ADD COLUMN "game_id" text,
      ADD COLUMN "game_name" text,
      ADD COLUMN "games_visible" boolean,
      ADD COLUMN "games_synced_at" timestamptz,
      ADD COLUMN "linked_at" timestamptz NOT NULL DEFAULT now()
    `);
    await queryRunner.query(`
      CREATE TABLE "steam_owned_games" (
        "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "app_id" integer NOT NULL,
        "name" text NOT NULL,
        "icon_hash" text,
        "playtime_minutes" integer NOT NULL DEFAULT 0,
        "playtime_2weeks_minutes" integer NOT NULL DEFAULT 0,
        "last_played_at" timestamptz,
        CONSTRAINT "pk_steam_owned_games" PRIMARY KEY ("user_id", "app_id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "idx_steam_owned_games_app_id" ON "steam_owned_games" ("app_id")
    `);
    await replaceActionCheck(queryRunner, ACTIONS_AFTER);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "auth_audit_events"
      WHERE "action" IN ('steam_link', 'steam_unlink', 'steam_login')
    `);
    await replaceActionCheck(queryRunner, ACTIONS_BEFORE);
    await queryRunner.query('DROP TABLE "steam_owned_games"');
    await queryRunner.query(`
      ALTER TABLE "steam_profiles"
      DROP COLUMN "linked_at",
      DROP COLUMN "games_synced_at",
      DROP COLUMN "games_visible",
      DROP COLUMN "game_name",
      DROP COLUMN "game_id",
      DROP COLUMN "show_on_profile"
    `);
    await queryRunner.query(`
      ALTER TABLE "auth_identities"
      DROP CONSTRAINT "uq_auth_identities_user_provider"
    `);
    await queryRunner.query('DROP TABLE "steam_auth_intents"');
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
