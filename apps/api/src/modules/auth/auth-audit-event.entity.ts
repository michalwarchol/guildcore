import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export const AUTH_AUDIT_ACTIONS = [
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
  'steam_link',
  'steam_unlink',
  'steam_login',
] as const;

export type AuthAuditAction = (typeof AUTH_AUDIT_ACTIONS)[number];

@Entity({ name: 'auth_audit_events' })
@Index('idx_auth_audit_events_user_created', ['userId', 'createdAt'])
export class AuthAuditEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ type: 'varchar', length: 32 })
  action: AuthAuditAction;

  @Column({ type: 'varchar', length: 64, nullable: true })
  ip: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
