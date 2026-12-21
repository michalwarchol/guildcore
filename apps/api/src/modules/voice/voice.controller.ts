import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import {
  type AuthenticatedRequest,
  SessionAuthGuard,
} from '../auth/session-auth.guard';
import { User } from '../users/user.entity';
import { GuildVoiceResponseDto, VoiceJoinResponseDto } from './voice.dto';
import { VoiceService } from './voice.service';

const JOIN_RATE_LIMIT = 30;
const JOIN_RATE_WINDOW_MS = 60_000;

@ApiTags('voice')
@ApiCookieAuth('guildcore.session')
@Controller()
@UseGuards(SessionAuthGuard)
export class VoiceController {
  constructor(private readonly voice: VoiceService) {}

  @Post('voice/channels/:channelId/join')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @Throttle({
    default: {
      limit: JOIN_RATE_LIMIT,
      ttl: JOIN_RATE_WINDOW_MS,
      getTracker: (request: Record<string, unknown>) => userTracker(request),
    },
  })
  @ApiOperation({
    summary: 'Get a LiveKit token for a voice channel',
    description:
      'A user has one voice connection: joining ends their call in any other channel or on any other device.',
  })
  @ApiOkResponse({ type: VoiceJoinResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiTooManyRequestsResponse()
  @ApiServiceUnavailableResponse()
  join(
    @Req() request: AuthenticatedRequest,
    @Param('channelId', ParseUUIDPipe) channelId: string,
  ): Promise<VoiceJoinResponseDto> {
    const { currentUser, sessionId } = request;
    if (!currentUser || !sessionId) {
      throw new UnauthorizedException();
    }
    return this.voice.join(currentUser.id, sessionId, channelId);
  }

  @Delete('voice/channels/:channelId/participants/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({
    summary: 'Disconnect a member from a voice channel',
    description:
      'Administrator or Manage Guild; never the owner. The member may join again.',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  disconnect(
    @CurrentUser() user: User,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    return this.voice.disconnect(user.id, channelId, userId);
  }

  @Get('guilds/:guildId/voice')
  @ApiOperation({ summary: 'Who is in each voice channel of a guild' })
  @ApiOkResponse({ type: GuildVoiceResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  forGuild(
    @CurrentUser() user: User,
    @Param('guildId', ParseUUIDPipe) guildId: string,
  ): Promise<GuildVoiceResponseDto> {
    return this.voice.forGuild(user.id, guildId);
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
