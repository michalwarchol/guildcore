import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { MemberTier } from '../guilds/permissions';

export type NotificationType =
  'guild_joined' | 'role_changed' | 'event_updated';

export interface GuildJoinedData {
  guildName: string;
}

export interface RoleChangedData {
  guildName: string;
  actorName: string;
  fromTier: MemberTier;
  toTier: MemberTier;
}

export interface EventUpdatedData {
  guildName: string;
  channelName: string;
  eventName: string;
  actorName: string;
}

export type NotificationData =
  GuildJoinedData | RoleChangedData | EventUpdatedData;

/**
 * Something that happened to a user, listed behind the header bell. Names
 * are copied in `data` when it is created, so the list needs no joins and
 * reads as it did at the time.
 */
@Entity({ name: 'notifications' })
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 32 })
  type: NotificationType;

  @Column({ name: 'guild_id', type: 'uuid' })
  guildId: string;

  @Column({ name: 'channel_id', type: 'uuid', nullable: true })
  channelId: string | null;

  @Column({ name: 'message_id', type: 'uuid', nullable: true })
  messageId: string | null;

  @Column({ name: 'event_id', type: 'uuid', nullable: true })
  eventId: string | null;

  /** Null once the actor has deleted their account. */
  @Column({ name: 'actor_id', type: 'uuid', nullable: true })
  actorId: string | null;

  @Column({ type: 'jsonb' })
  data: NotificationData;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz', precision: 3 })
  createdAt: Date;

  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  readAt: Date | null;
}
