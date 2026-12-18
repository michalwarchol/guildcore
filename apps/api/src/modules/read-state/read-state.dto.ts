import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsUUID } from 'class-validator';

export class MarkChannelReadRequestDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'The newest message of the channel the caller has seen. The marker never moves back.',
  })
  @IsUUID('all')
  messageId: string;
}

export class ChannelReadStateResponseDto {
  @ApiProperty({ format: 'uuid' })
  channelId: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The newest message that is not deleted; null when empty',
  })
  lastMessageId: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastMessageAt: string | null;

  @ApiProperty({
    format: 'date-time',
    description:
      'Where the caller has read up to; their join time when they have not read the channel yet',
  })
  lastReadAt: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The message read last; null when the join time stands in. Messages after (lastReadAt, lastReadMessageId) are unread.',
  })
  lastReadMessageId: string | null;
}

export class GuildReadStateResponseDto {
  @ApiProperty({
    type: ChannelReadStateResponseDto,
    isArray: true,
    description: 'Every text channel of the guild',
  })
  @Type(() => ChannelReadStateResponseDto)
  channels: ChannelReadStateResponseDto[];
}

/** Sent to `guild:{id}` once a message is created in one of its channels. */
export interface ChannelActivityEvent {
  guildId: string;
  channelId: string;
  messageId: string;
  createdAt: string;
  authorId: string | null;
}

/** Sent to `user:{id}` when the user's marker for a channel moves forward. */
export interface ChannelReadEvent {
  guildId: string;
  channelId: string;
  lastReadAt: string;
  lastReadMessageId: string;
}
