import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import type { StoredUpload } from '@nestjs/storage';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  commitUpload,
  DiscardFailedUploadInterceptor,
} from '../../storage/discard-failed-upload.interceptor';
import { CurrentUser } from '../auth/current-user.decorator';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { User } from '../users/user.entity';
import {
  CreateMessageRequestDto,
  MessagePageResponseDto,
  MessageResponseDto,
  PinnedMessagesResponseDto,
  UpdateMessageRequestDto,
} from './message.dto';
import {
  MAX_MESSAGE_ATTACHMENTS,
  MAX_MESSAGE_IMAGES,
  MESSAGE_ATTACHMENTS_FIELD,
  MESSAGE_IMAGES_FIELD,
  messageUpload,
} from './message-uploads';
import { MAX_PINNED_MESSAGES } from './message.entity';
import { MessagesService } from './messages.service';

const MESSAGE_RATE_LIMIT = 30;
const MESSAGE_RATE_WINDOW_MS = 60_000;

@ApiTags('messages')
@ApiCookieAuth('guildcore.session')
@Controller()
@UseGuards(SessionAuthGuard)
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get('channels/:channelId/messages')
  @ApiOperation({
    summary: 'List messages in a text channel, newest first',
    description:
      'Without parameters, returns the newest page. `cursor` loads older ' +
      'messages, `after` newer ones, and `around` a page centred on one ' +
      'message, for jumping to it. Use at most one of the three.',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'A nextCursor' })
  @ApiQuery({ name: 'after', required: false, description: 'A newerCursor' })
  @ApiQuery({ name: 'around', required: false, format: 'uuid' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOkResponse({ type: MessagePageResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  list(
    @CurrentUser() user: User,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Query('cursor') cursor?: string,
    @Query('after') after?: string,
    @Query('around', new ParseUUIDPipe({ optional: true })) around?: string,
    @Query('limit') limit?: string,
  ): Promise<MessagePageResponseDto> {
    return this.messages.list(user.id, channelId, {
      cursor,
      after,
      around,
      limit,
    });
  }

  @Get('channels/:channelId/pins')
  @ApiOperation({
    summary: 'List pinned messages in a text channel, latest pin first',
  })
  @ApiOkResponse({ type: PinnedMessagesResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  listPins(
    @CurrentUser() user: User,
    @Param('channelId', ParseUUIDPipe) channelId: string,
  ): Promise<PinnedMessagesResponseDto> {
    return this.messages.listPins(user.id, channelId);
  }

  @Post('channels/:channelId/messages')
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @Throttle({
    default: {
      limit: MESSAGE_RATE_LIMIT,
      ttl: MESSAGE_RATE_WINDOW_MS,
      getTracker: (request: Record<string, unknown>) =>
        messageRateTracker(request),
    },
  })
  @UseInterceptors(
    DiscardFailedUploadInterceptor,
    FileFieldsInterceptor(
      [
        { name: MESSAGE_IMAGES_FIELD, maxCount: MAX_MESSAGE_IMAGES },
        { name: MESSAGE_ATTACHMENTS_FIELD, maxCount: MAX_MESSAGE_ATTACHMENTS },
      ],
      messageUpload(),
    ),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({
    description:
      'JSON with `parts`, or multipart with `parts` as a JSON string plus up to 10 ' +
      '`images` (JPEG, PNG, WebP, GIF; 8 MiB each) and 5 `attachments` (PDF, ZIP, ' +
      'UTF-8 text or images; 25 MiB each), at most 10 files in all. A message needs ' +
      'text or at least one file.',
    schema: {
      type: 'object',
      properties: {
        clientMessageId: { type: 'string', format: 'uuid' },
        parts: {
          type: 'string',
          example: '[{"type":"text","text":"hello"}]',
        },
        [MESSAGE_IMAGES_FIELD]: {
          type: 'array',
          maxItems: MAX_MESSAGE_IMAGES,
          items: { type: 'string', format: 'binary' },
        },
        [MESSAGE_ATTACHMENTS_FIELD]: {
          type: 'array',
          maxItems: MAX_MESSAGE_ATTACHMENTS,
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiOperation({ summary: 'Send a message with text, images and attachments' })
  @ApiCreatedResponse({ type: MessageResponseDto })
  @ApiOkResponse({
    type: MessageResponseDto,
    description: 'Idempotent replay of clientMessageId',
  })
  @ApiConflictResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiPayloadTooLargeResponse()
  @ApiUnsupportedMediaTypeResponse()
  async create(
    @CurrentUser() user: User,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Body() body: CreateMessageRequestDto,
    @UploadedFiles() files: MessageFiles | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.messages.create(user.id, channelId, body, {
      images: files?.[MESSAGE_IMAGES_FIELD] ?? [],
      attachments: files?.[MESSAGE_ATTACHMENTS_FIELD] ?? [],
    });
    commitUpload(request);
    response
      .status(result.created ? HttpStatus.CREATED : HttpStatus.OK)
      .json(result.message);
  }

  @Patch('messages/:messageId')
  @UseGuards(CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({ summary: 'Edit your own text message' })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiConflictResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  update(
    @CurrentUser() user: User,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @Body() body: UpdateMessageRequestDto,
  ): Promise<MessageResponseDto> {
    return this.messages.update(user.id, messageId, body.parts);
  }

  @Put('messages/:messageId/pin')
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @Throttle({
    default: {
      limit: MESSAGE_RATE_LIMIT,
      ttl: MESSAGE_RATE_WINDOW_MS,
      getTracker: (request: Record<string, unknown>) =>
        messageRateTracker(request),
    },
  })
  @ApiOperation({
    summary: 'Pin a message in its channel',
    description: `Needs Send Messages. A channel holds at most ${MAX_PINNED_MESSAGES} pinned messages. Pinning a pinned message changes nothing.`,
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiConflictResponse({
    description: 'The message is deleted, or the channel is full',
  })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  pin(
    @CurrentUser() user: User,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ): Promise<MessageResponseDto> {
    return this.messages.pin(user.id, messageId);
  }

  @Delete('messages/:messageId/pin')
  @UseGuards(CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({
    summary: 'Unpin a message',
    description:
      'Needs Send Messages. Unpinning an unpinned message changes nothing.',
  })
  @ApiOkResponse({ type: MessageResponseDto })
  @ApiConflictResponse({ description: 'The message is deleted' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  unpin(
    @CurrentUser() user: User,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ): Promise<MessageResponseDto> {
    return this.messages.unpin(user.id, messageId);
  }

  @Delete('messages/:messageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({
    summary: 'Remove your own message, or any message as an administrator',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  remove(
    @CurrentUser() user: User,
    @Param('messageId', ParseUUIDPipe) messageId: string,
  ): Promise<void> {
    return this.messages.remove(user.id, messageId);
  }
}

type MessageFiles = Partial<Record<string, StoredUpload[]>>;

function messageRateTracker(request: Record<string, unknown>): string {
  const user = request.currentUser;
  if (isUser(user)) {
    return user.id;
  }
  return 'anonymous';
}

function isUser(value: unknown): value is { id: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string'
  );
}
