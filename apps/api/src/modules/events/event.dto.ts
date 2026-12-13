import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  MessageAuthorResponseDto,
  MessageResponseDto,
} from '../messages/message.dto';

export const EVENT_NAME_MAX_LENGTH = 100;
export const EVENT_DESCRIPTION_MAX_LENGTH = 1000;
export const EVENT_MIN_DURATION_MINUTES = 15;
export const EVENT_MAX_DURATION_MINUTES = 1440;
export const EVENT_MIN_SLOTS = 1;
export const EVENT_MAX_SLOTS = 100;

function trimmed({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateEventRequestDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Idempotency key for the event message; reuse it on retries',
  })
  @IsOptional()
  @IsUUID()
  clientMessageId?: string;

  @ApiProperty({ minLength: 1, maxLength: EVENT_NAME_MAX_LENGTH })
  @Transform(trimmed)
  @IsString()
  @Length(1, EVENT_NAME_MAX_LENGTH)
  @Matches(/\S/, { message: 'name must include a non-whitespace character' })
  name: string;

  @ApiPropertyOptional({ maxLength: EVENT_DESCRIPTION_MAX_LENGTH })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(EVENT_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Start time with a UTC offset; must be in the future',
  })
  @IsISO8601({ strict: true, strictSeparator: true })
  startsAt: string;

  @ApiProperty({
    minimum: EVENT_MIN_DURATION_MINUTES,
    maximum: EVENT_MAX_DURATION_MINUTES,
  })
  @IsInt()
  @Min(EVENT_MIN_DURATION_MINUTES)
  @Max(EVENT_MAX_DURATION_MINUTES)
  durationMinutes: number;

  @ApiProperty({
    minimum: EVENT_MIN_SLOTS,
    maximum: EVENT_MAX_SLOTS,
    description: 'Includes the creator, who joins automatically',
  })
  @IsInt()
  @Min(EVENT_MIN_SLOTS)
  @Max(EVENT_MAX_SLOTS)
  maxSlots: number;
}

/** Fields left out keep their value. */
export class UpdateEventRequestDto extends PartialType(
  OmitType(CreateEventRequestDto, ['clientMessageId'] as const),
) {}

export class EventResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  guildId: string;

  @ApiProperty({ format: 'uuid' })
  channelId: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  messageId: string | null;

  @ApiProperty({
    type: MessageAuthorResponseDto,
    nullable: true,
    description: 'Null once the creator has deleted their account',
  })
  @Type(() => MessageAuthorResponseDto)
  creator: MessageAuthorResponseDto | null;

  @ApiProperty()
  name: string;

  @ApiProperty()
  description: string;

  @ApiProperty({ format: 'date-time' })
  startsAt: string;

  @ApiProperty({
    minimum: EVENT_MIN_DURATION_MINUTES,
    maximum: EVENT_MAX_DURATION_MINUTES,
  })
  durationMinutes: number;

  @ApiProperty({ format: 'date-time' })
  endsAt: string;

  @ApiProperty({ minimum: EVENT_MIN_SLOTS, maximum: EVENT_MAX_SLOTS })
  maxSlots: number;

  @ApiProperty({
    type: MessageAuthorResponseDto,
    isArray: true,
    description: 'Participants in the order they joined',
  })
  @Type(() => MessageAuthorResponseDto)
  participants: MessageAuthorResponseDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export class CreateEventResponseDto {
  @ApiProperty({ type: EventResponseDto })
  @Type(() => EventResponseDto)
  event: EventResponseDto;

  @ApiProperty({ type: MessageResponseDto })
  @Type(() => MessageResponseDto)
  message: MessageResponseDto;
}

export class UpdateEventResponseDto {
  @ApiProperty({ type: EventResponseDto })
  @Type(() => EventResponseDto)
  event: EventResponseDto;

  @ApiProperty({
    type: MessageResponseDto,
    nullable: true,
    description: 'The edited event message; null when nothing changed',
  })
  @Type(() => MessageResponseDto)
  message: MessageResponseDto | null;
}

export class EventDeletedDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  guildId: string;

  @ApiProperty({ format: 'uuid' })
  channelId: string;
}
