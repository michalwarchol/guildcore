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
  MarkMentionsReadRequestDto,
  UnreadMentionsResponseDto,
} from './mention.dto';
import { MentionsService } from './mentions.service';

const READ_RATE_LIMIT = 120;
const READ_RATE_WINDOW_MS = 60_000;

@ApiTags('mentions')
@ApiCookieAuth('guildcore.session')
@Controller()
@UseGuards(SessionAuthGuard)
export class MentionsController {
  constructor(private readonly mentions: MentionsService) {}

  @Get('guilds/:guildId/mentions/unread')
  @ApiOperation({
    summary: 'Unread mentions of the caller, per channel of a guild',
  })
  @ApiOkResponse({ type: UnreadMentionsResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  unread(
    @CurrentUser() user: User,
    @Param('guildId', ParseUUIDPipe) guildId: string,
  ): Promise<UnreadMentionsResponseDto> {
    return this.mentions.unreadForGuild(user.id, guildId);
  }

  @Post('mentions/read')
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
    summary: 'Mark mentions of the caller in seen messages as read',
    description:
      'Clients call this once a message that mentions the caller has been on screen. Unknown ids and mentions already read are ignored.',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  markRead(
    @CurrentUser() user: User,
    @Body() body: MarkMentionsReadRequestDto,
  ): Promise<void> {
    return this.mentions.markRead(user.id, body.messageIds);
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
