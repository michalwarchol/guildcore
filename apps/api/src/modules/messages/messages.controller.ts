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
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../auth/current-user.decorator';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { User } from '../users/user.entity';
import {
  CreateMessageRequestDto,
  MessagePageResponseDto,
  MessageResponseDto,
  UpdateMessageRequestDto,
} from './message.dto';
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
  @ApiOperation({ summary: 'List messages in a text channel, newest first' })
  @ApiOkResponse({ type: MessagePageResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  list(
    @CurrentUser() user: User,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ): Promise<MessagePageResponseDto> {
    return this.messages.list(user.id, channelId, cursor, limit);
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
  @ApiOperation({ summary: 'Send a text message' })
  @ApiCreatedResponse({ type: MessageResponseDto })
  @ApiOkResponse({
    type: MessageResponseDto,
    description: 'Idempotent replay of clientMessageId',
  })
  @ApiConflictResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async create(
    @CurrentUser() user: User,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Body() body: CreateMessageRequestDto,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.messages.create(user.id, channelId, body);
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
