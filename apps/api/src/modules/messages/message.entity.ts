import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export const MESSAGE_KIND_USER = 'user';

export type MessageKind = typeof MESSAGE_KIND_USER;

/** A text body. Later part types (image, attachment, link preview) extend this union. */
export interface TextPart {
  type: 'text';
  text: string;
}

export type MessagePart = TextPart;

@Entity({ name: 'messages' })
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'channel_id', type: 'uuid' })
  channelId: string;

  @Column({ name: 'author_id', type: 'uuid' })
  authorId: string;

  @Column({ name: 'client_message_id', type: 'uuid', nullable: true })
  clientMessageId: string | null;

  @Column({ type: 'varchar', length: 16, default: MESSAGE_KIND_USER })
  kind: MessageKind;

  @Column({ type: 'jsonb' })
  parts: MessagePart[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'edited_at', type: 'timestamptz', nullable: true })
  editedAt: Date | null;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
