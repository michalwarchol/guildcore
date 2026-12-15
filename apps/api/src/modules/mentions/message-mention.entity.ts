import { Column, Entity, PrimaryColumn } from 'typeorm';

/** A member mentioned in a message; unread until they have seen it. */
@Entity({ name: 'message_mentions' })
export class MessageMention {
  @PrimaryColumn({ name: 'message_id', type: 'uuid' })
  messageId: string;

  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'channel_id', type: 'uuid' })
  channelId: string;

  @Column({ name: 'guild_id', type: 'uuid' })
  guildId: string;

  @Column({ name: 'message_created_at', type: 'timestamptz', precision: 3 })
  messageCreatedAt: Date;

  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  readAt: Date | null;
}
