import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';

export const MAX_READ_BATCH = 50;

export class MarkMentionsReadRequestDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: MAX_READ_BATCH,
    description: 'Messages the caller has seen. Others are ignored.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_READ_BATCH)
  @IsUUID('all', { each: true })
  messageIds: string[];
}

export class ChannelMentionsResponseDto {
  @ApiProperty({ format: 'uuid' })
  channelId: string;

  @ApiProperty({ minimum: 1 })
  count: number;

  @ApiProperty({
    format: 'uuid',
    description: 'The earliest unread message that mentions the caller',
  })
  oldestMessageId: string;
}

export class UnreadMentionsResponseDto {
  @ApiProperty({
    type: ChannelMentionsResponseDto,
    isArray: true,
    description: 'Only channels with unread mentions',
  })
  @Type(() => ChannelMentionsResponseDto)
  channels: ChannelMentionsResponseDto[];
}

/** Sent to `user:{id}` whenever a channel's unread mention count may change. */
export interface MentionCountEvent {
  guildId: string;
  channelId: string;
  count: number;
  /** Null when nothing is unread. */
  oldestMessageId: string | null;
}
