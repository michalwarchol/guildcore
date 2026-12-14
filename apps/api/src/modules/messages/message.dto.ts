import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import { StoredImages } from '../../storage/stored-images.service';
import { User } from '../users/user.entity';
import { MESSAGE_TEXT_MAX_LENGTH, readableParts } from './message-parts';
import { MESSAGE_KIND_USER, Message, MessagePart } from './message.entity';

export class TextPartRequestDto {
  @ApiProperty({ enum: ['text'] })
  @IsIn(['text'])
  type: 'text';

  @ApiProperty({ minLength: 1, maxLength: MESSAGE_TEXT_MAX_LENGTH })
  @IsString()
  @Length(1, MESSAGE_TEXT_MAX_LENGTH)
  @Matches(/\S/, {
    message: 'text must include a non-whitespace character',
  })
  text: string;
}

function parsePartsField({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  if (value.trim() === '') {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return value; // left as a string, so @IsArray rejects it
  }
  if (!Array.isArray(parsed)) {
    return parsed;
  }
  return parsed.map((part: unknown) =>
    typeof part === 'object' && part !== null
      ? plainToInstance(TextPartRequestDto, part)
      : part,
  );
}

export class CreateMessageRequestDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  clientMessageId?: string;

  @ApiPropertyOptional({
    type: TextPartRequestDto,
    isArray: true,
    minItems: 0,
    maxItems: 1,
    description:
      'Optional when the message carries files. In multipart requests, send it as a JSON string.',
  })
  @IsOptional()
  @Transform(parsePartsField)
  @IsArray()
  @ArrayMaxSize(1)
  @ValidateNested({ each: true })
  @Type(() => TextPartRequestDto)
  parts?: TextPartRequestDto[];
}

export class UpdateMessageRequestDto {
  @ApiProperty({
    type: TextPartRequestDto,
    isArray: true,
    minItems: 1,
    maxItems: 1,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1)
  @ValidateNested({ each: true })
  @Type(() => TextPartRequestDto)
  parts: TextPartRequestDto[];
}

export class MessageAuthorResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  username: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty({ nullable: true })
  avatarUrl: string | null;
}

export class TextPartResponseDto {
  @ApiProperty({ enum: ['text'] })
  type: 'text';

  @ApiProperty()
  text: string;
}

export class ImagePartResponseDto {
  @ApiProperty({ enum: ['image'] })
  type: 'image';

  @ApiProperty({ description: 'Signed URL, valid for one hour' })
  url: string;

  @ApiProperty()
  contentType: string;

  @ApiProperty({ description: 'Size in bytes' })
  size: number;
}

export class AttachmentPartResponseDto {
  @ApiProperty({ enum: ['attachment'] })
  type: 'attachment';

  @ApiProperty({
    description: 'Signed download URL, valid for one hour',
  })
  url: string;

  @ApiProperty()
  filename: string;

  @ApiProperty()
  contentType: string;

  @ApiProperty({ description: 'Size in bytes' })
  size: number;
}

export class EventPartResponseDto {
  @ApiProperty({ enum: ['event'] })
  type: 'event';

  @ApiProperty({ format: 'uuid' })
  eventId: string;

  @ApiProperty({ description: 'Event name when the event was created' })
  name: string;

  @ApiProperty()
  description: string;

  @ApiProperty({ format: 'date-time' })
  startsAt: string;

  @ApiProperty({ minimum: 15, maximum: 1440 })
  durationMinutes: number;

  @ApiProperty({ minimum: 1, maximum: 100 })
  maxSlots: number;
}

export type MessagePartResponseDto =
  | TextPartResponseDto
  | ImagePartResponseDto
  | AttachmentPartResponseDto
  | EventPartResponseDto;

@ApiExtraModels(
  TextPartResponseDto,
  ImagePartResponseDto,
  AttachmentPartResponseDto,
  EventPartResponseDto,
)
export class MessageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  channelId: string;

  @ApiProperty({
    type: MessageAuthorResponseDto,
    nullable: true,
    description: 'Null once the author has deleted their account',
  })
  @Type(() => MessageAuthorResponseDto)
  author: MessageAuthorResponseDto | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  clientMessageId: string | null;

  @ApiProperty({ enum: [MESSAGE_KIND_USER] })
  kind: typeof MESSAGE_KIND_USER;

  @ApiProperty({
    type: 'array',
    items: {
      oneOf: [
        { $ref: getSchemaPath(TextPartResponseDto) },
        { $ref: getSchemaPath(ImagePartResponseDto) },
        { $ref: getSchemaPath(AttachmentPartResponseDto) },
        { $ref: getSchemaPath(EventPartResponseDto) },
      ],
      discriminator: { propertyName: 'type' },
    },
  })
  parts: MessagePartResponseDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  editedAt: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  deletedAt: string | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    description: 'When the message was pinned in its channel; null if not',
  })
  pinnedAt: string | null;

  @ApiProperty({
    type: MessageAuthorResponseDto,
    nullable: true,
    description:
      'Who pinned the message; null when it is not pinned or that account was deleted',
  })
  @Type(() => MessageAuthorResponseDto)
  pinnedBy: MessageAuthorResponseDto | null;
}

export class MessagePageResponseDto {
  @ApiProperty({
    type: MessageResponseDto,
    isArray: true,
    description: 'Newest first',
  })
  @Type(() => MessageResponseDto)
  messages: MessageResponseDto[];

  @ApiProperty({
    nullable: true,
    description: 'Pass as `cursor` to load the next older page',
  })
  nextCursor: string | null;

  @ApiProperty({
    nullable: true,
    description:
      'Pass as `after` to load the next newer page; null at the newest message',
  })
  newerCursor: string | null;
}

export class PinnedMessagesResponseDto {
  @ApiProperty({
    type: MessageResponseDto,
    isArray: true,
    description: 'Most recently pinned first',
  })
  @Type(() => MessageResponseDto)
  messages: MessageResponseDto[];
}

export async function toMessageAuthor(
  author: User,
  images: StoredImages,
): Promise<MessageAuthorResponseDto> {
  return {
    id: author.id,
    username: author.username,
    displayName: author.displayName,
    avatarUrl: await images.sign(author.avatarKey),
  };
}

export async function toMessageResponse(
  message: Message,
  author: User | null,
  pinner: User | null,
  images: StoredImages,
): Promise<MessageResponseDto> {
  return {
    id: message.id,
    channelId: message.channelId,
    author: author ? await toMessageAuthor(author, images) : null,
    clientMessageId: message.clientMessageId,
    kind: message.kind,
    parts: await Promise.all(
      readableParts(message.deletedAt, message.parts).map((part) =>
        toPartResponse(part, images),
      ),
    ),
    createdAt: message.createdAt.toISOString(),
    editedAt: message.editedAt ? message.editedAt.toISOString() : null,
    deletedAt: message.deletedAt ? message.deletedAt.toISOString() : null,
    pinnedAt: message.pinnedAt ? message.pinnedAt.toISOString() : null,
    pinnedBy:
      message.pinnedAt && pinner ? await toMessageAuthor(pinner, images) : null,
  };
}

async function toPartResponse(
  part: MessagePart,
  images: StoredImages,
): Promise<MessagePartResponseDto> {
  switch (part.type) {
    case 'text':
      return { type: 'text', text: part.text };
    case 'image':
      return {
        type: 'image',
        url: await images.sign(part.key),
        contentType: part.contentType,
        size: part.size,
      };
    case 'attachment':
      return {
        type: 'attachment',
        url: await images.signDownload(part.key, part.filename),
        filename: part.filename,
        contentType: part.contentType,
        size: part.size,
      };
    case 'event':
      return { ...part };
  }
}
