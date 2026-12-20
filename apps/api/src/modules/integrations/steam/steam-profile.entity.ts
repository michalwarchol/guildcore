import { Column, Entity, PrimaryColumn } from 'typeorm';

export type SteamVisibility = 'public' | 'private';

/** Cached Steam data of a linked account. The link itself is an auth identity. */
@Entity({ name: 'steam_profiles' })
export class SteamProfile {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'steam_id', type: 'text', unique: true })
  steamId: string;

  @Column({ name: 'persona_name', type: 'text', nullable: true })
  personaName: string | null;

  @Column({ name: 'avatar_url', type: 'text', nullable: true })
  avatarUrl: string | null;

  @Column({ name: 'profile_url', type: 'text', nullable: true })
  profileUrl: string | null;

  @Column({ name: 'visibility_state', type: 'text', nullable: true })
  visibilityState: SteamVisibility | null;

  @Column({ name: 'game_id', type: 'text', nullable: true })
  gameId: string | null;

  @Column({ name: 'game_name', type: 'text', nullable: true })
  gameName: string | null;

  @Column({ name: 'last_synced_at', type: 'timestamptz', nullable: true })
  lastSyncedAt: Date | null;

  @Column({ name: 'games_visible', type: 'boolean', nullable: true })
  gamesVisible: boolean | null;

  @Column({ name: 'games_synced_at', type: 'timestamptz', nullable: true })
  gamesSyncedAt: Date | null;

  @Column({ name: 'show_on_profile', type: 'boolean', default: true })
  showOnProfile: boolean;

  @Column({ name: 'linked_at', type: 'timestamptz', default: () => 'now()' })
  linkedAt: Date;
}
