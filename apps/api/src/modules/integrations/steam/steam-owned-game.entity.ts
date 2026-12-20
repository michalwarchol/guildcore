import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

/** A game in a linked user's public Steam library, as last fetched. */
@Entity({ name: 'steam_owned_games' })
@Index('idx_steam_owned_games_app_id', ['appId'])
export class SteamOwnedGame {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @PrimaryColumn({ name: 'app_id', type: 'integer' })
  appId: number;

  @Column({ type: 'text' })
  name: string;

  @Column({ name: 'icon_hash', type: 'text', nullable: true })
  iconHash: string | null;

  @Column({ name: 'playtime_minutes', type: 'integer', default: 0 })
  playtimeMinutes: number;

  @Column({ name: 'playtime_2weeks_minutes', type: 'integer', default: 0 })
  playtime2WeeksMinutes: number;

  @Column({ name: 'last_played_at', type: 'timestamptz', nullable: true })
  lastPlayedAt: Date | null;
}
