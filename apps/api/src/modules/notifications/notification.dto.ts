import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import type { NotificationData, NotificationType } from './notification.entity';

const TYPES: NotificationType[] = [
  'guild_joined',
  'role_changed',
  'event_updated',
];

export class NotificationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: TYPES })
  type: NotificationType;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty()
  read: boolean;

  @ApiProperty({ format: 'uuid' })
  guildId: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  channelId: string | null;

  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'For event_updated: the message that shows the event',
  })
  messageId: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  eventId: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  actorId: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Names as they were when it happened. Always guildName; role_changed adds actorName, fromTier and toTier; event_updated adds actorName, channelName and eventName.',
  })
  data: NotificationData;
}

export class NotificationListResponseDto {
  @ApiProperty({ type: NotificationResponseDto, isArray: true })
  notifications: NotificationResponseDto[];

  @ApiProperty({ minimum: 0 })
  unreadCount: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` to load older notifications',
  })
  nextCursor: string | null;
}

export class MarkNotificationsReadRequestDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The newest notification the caller has seen. It and every older one are marked read.',
  })
  @IsUUID('all')
  throughId: string;
}

/** Sent to `user:{id}` for each new notification. */
export interface NotificationCreatedEvent {
  notification: NotificationResponseDto;
  /** The whole count, never a delta. */
  unreadCount: number;
}

/** Sent to `user:{id}` after the user marked notifications read. */
export interface NotificationReadEvent {
  unreadCount: number;
}
