import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { User } from '../users/user.entity';
import {
  GuildReadStateResponseDto,
  MarkChannelReadRequestDto,
} from './read-state.dto';
import { ReadStateService } from './read-state.service';

const READ_RATE_LIMIT = 120;
const READ_RATE_WINDOW_MS = 60_000;

@ApiTags('read-state')
@ApiCookieAuth('guildcore.session')
@Controller()
@UseGuards(SessionAuthGuard)
export class ReadStateController {
  constructor(private readonly readState: ReadStateService) {}

  @Get('guilds/:guildId/read-state')
  @ApiOperation({
    summary: 'Newest message and read position of every text channel',
    description:
      'A channel is unread when (lastMessageAt, lastMessageId) comes after (lastReadAt, lastReadMessageId).',
  })
  @ApiOkResponse({ type: GuildReadStateResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  forGuild(
    @CurrentUser() user: User,
    @Param('guildId', ParseUUIDPipe) guildId: string,
  ): Promise<GuildReadStateResponseDto> {
    return this.readState.forGuild(user.id, guildId);
  }

  @Post('channels/:channelId/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @Throttle({
    default: {
      limit: READ_RATE_LIMIT,
      ttl: READ_RATE_WINDOW_MS,
      getTracker: (request: Record<string, unknown>) => userTracker(request),
    },
  })
  @ApiOperation({
    summary: 'Mark a channel read up to a message',
    description:
      'Moves the caller’s marker forward to the message. An older message than the current marker changes nothing.',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  markRead(
    @CurrentUser() user: User,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Body() body: MarkChannelReadRequestDto,
  ): Promise<void> {
    return this.readState.markRead(user.id, channelId, body.messageId);
  }
}

function userTracker(request: Record<string, unknown>): string {
  const user = request.currentUser;
  if (
    typeof user === 'object' &&
    user !== null &&
    'id' in user &&
    typeof user.id === 'string'
  ) {
    return user.id;
  }
  return 'anonymous';
}
