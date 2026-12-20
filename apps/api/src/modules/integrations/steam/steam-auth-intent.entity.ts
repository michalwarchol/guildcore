import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export type SteamIntentPurpose = 'link' | 'login';

/**
 * One Steam OpenID round trip. The raw token lives only in the browser's
 * cookie; consuming the intent marks it used, so a callback cannot be replayed.
 */
@Entity({ name: 'steam_auth_intents' })
@Index('idx_steam_auth_intents_expires_at', ['expiresAt'])
export class SteamAuthIntent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'token_hash', type: 'text', unique: true })
  tokenHash: string;

  @Column({ type: 'varchar', length: 16 })
  purpose: SteamIntentPurpose;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ name: 'session_id', type: 'uuid', nullable: true })
  sessionId: string | null;

  @Column({ name: 'invite_token', type: 'text', nullable: true })
  inviteToken: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true })
  consumedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
