import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export const MESSAGE_KIND_USER = 'user';

export type MessageKind = typeof MESSAGE_KIND_USER;

export interface TextPart {
  type: 'text';
  text: string;
}

export interface ImagePart {
  type: 'image';
  key: string;
  contentType: string;
  size: number;
}

export interface AttachmentPart {
  type: 'attachment';
  key: string;
  filename: string;
  contentType: string;
  size: number;
}

export type FilePart = ImagePart | AttachmentPart;

/**
 * A snapshot of the event's details, rewritten when the event is updated, so
 * the card renders without a second request. Live participant data comes from the events endpoints.
 */
export interface EventPart {
  type: 'event';
  eventId: string;
  name: string;
  description: string;
  startsAt: string;
  durationMinutes: number;
  maxSlots: number;
}

export type MessagePart = TextPart | FilePart | EventPart;

export const MAX_PINNED_MESSAGES = 50;

@Entity({ name: 'messages' })
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'channel_id', type: 'uuid' })
  channelId: string;

  /** Null once the author has deleted their account. */
  @Column({ name: 'author_id', type: 'uuid', nullable: true })
  authorId: string | null;

  @Column({ name: 'client_message_id', type: 'uuid', nullable: true })
  clientMessageId: string | null;

  @Column({ type: 'varchar', length: 16, default: MESSAGE_KIND_USER })
  kind: MessageKind;

  @Column({ type: 'jsonb' })
  parts: MessagePart[];

  /** Milliseconds, so a history cursor (a JavaScript date) matches exactly. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz', precision: 3 })
  createdAt: Date;

  @Column({ name: 'edited_at', type: 'timestamptz', nullable: true })
  editedAt: Date | null;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  /** Set while the message is pinned in its channel; cleared on removal. */
  @Column({ name: 'pinned_at', type: 'timestamptz', nullable: true })
  pinnedAt: Date | null;

  /** Who pinned it; null when unpinned or after that account was deleted. */
  @Column({ name: 'pinned_by_id', type: 'uuid', nullable: true })
  pinnedById: string | null;
}
