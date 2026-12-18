import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** The newest message a user has read in a text channel. */
@Entity({ name: 'read_markers' })
export class ReadMarker {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @PrimaryColumn({ name: 'channel_id', type: 'uuid' })
  channelId: string;

  @Column({ name: 'last_read_at', type: 'timestamptz', precision: 3 })
  lastReadAt: Date;

  /** Breaks ties between messages of the same millisecond. */
  @Column({ name: 'last_read_message_id', type: 'uuid' })
  lastReadMessageId: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
