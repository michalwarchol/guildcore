import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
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
import { MESSAGE_KIND_USER, Message } from './message.entity';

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

export class CreateMessageRequestDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  clientMessageId?: string;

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

export class MessageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  channelId: string;

  @ApiProperty({ type: MessageAuthorResponseDto })
  @Type(() => MessageAuthorResponseDto)
  author: MessageAuthorResponseDto;

  @ApiProperty({ format: 'uuid', nullable: true })
  clientMessageId: string | null;

  @ApiProperty({ enum: [MESSAGE_KIND_USER] })
  kind: typeof MESSAGE_KIND_USER;

  @ApiProperty({ type: TextPartResponseDto, isArray: true })
  @Type(() => TextPartResponseDto)
  parts: TextPartResponseDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time', nullable: true })
  editedAt: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  deletedAt: string | null;
}

export class MessagePageResponseDto {
  @ApiProperty({ type: MessageResponseDto, isArray: true })
  @Type(() => MessageResponseDto)
  messages: MessageResponseDto[];

  @ApiProperty({ nullable: true })
  nextCursor: string | null;
}

export async function toMessageResponse(
  message: Message,
  author: User,
  images: StoredImages,
): Promise<MessageResponseDto> {
  return {
    id: message.id,
    channelId: message.channelId,
    author: {
      id: author.id,
      username: author.username,
      displayName: author.displayName,
      avatarUrl: await images.sign(author.avatarKey),
    },
    clientMessageId: message.clientMessageId,
    kind: message.kind,
    parts: readableParts(message.deletedAt, message.parts),
    createdAt: message.createdAt.toISOString(),
    editedAt: message.editedAt ? message.editedAt.toISOString() : null,
    deletedAt: message.deletedAt ? message.deletedAt.toISOString() : null,
  };
}
