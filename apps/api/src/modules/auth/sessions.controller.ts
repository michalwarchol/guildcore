import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { clientIp } from './client-info';
import { CsrfGuard, CsrfMode } from './csrf.guard';
import {
  type AuthenticatedRequest,
  SessionAuthGuard,
} from './session-auth.guard';
import {
  ActivityQueryDto,
  AuthActivityResponseDto,
  SessionResponseDto,
} from './sessions.dto';

/** Lets a signed-in user review and end their own sessions. */
@ApiTags('auth')
@ApiCookieAuth('guildcore.session')
@Controller('auth')
@UseGuards(SessionAuthGuard)
export class SessionsController {
  constructor(private readonly auth: AuthService) {}

  @Get('sessions')
  @ApiOperation({ summary: 'List the active sessions of the current user' })
  @ApiOkResponse({ type: SessionResponseDto, isArray: true })
  @ApiUnauthorizedResponse()
  list(@Req() request: AuthenticatedRequest): Promise<SessionResponseDto[]> {
    const { userId, sessionId } = requireSession(request);
    return this.auth.listSessions(userId, sessionId);
  }

  @Delete('sessions')
  @HttpCode(204)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({ summary: 'Sign out every session except the current one' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  async revokeOthers(@Req() request: AuthenticatedRequest): Promise<void> {
    const { userId, sessionId } = requireSession(request);
    await this.auth.revokeOtherSessions(userId, sessionId, clientIp(request));
  }

  @Delete('sessions/:sessionId')
  @HttpCode(204)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({ summary: 'Sign out one of your other sessions' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'The current session was targeted' })
  @ApiNotFoundResponse({ description: 'No such active session of yours' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  async revoke(
    @Param('sessionId', new ParseUUIDPipe()) targetId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    const { userId, sessionId } = requireSession(request);
    await this.auth.revokeSession(
      userId,
      sessionId,
      targetId,
      clientIp(request),
    );
  }

  @Get('activity')
  @ApiOperation({ summary: 'List recent sign-in and account security events' })
  @ApiOkResponse({ type: AuthActivityResponseDto, isArray: true })
  @ApiUnauthorizedResponse()
  activity(
    @Query() query: ActivityQueryDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<AuthActivityResponseDto[]> {
    const { userId } = requireSession(request);
    return this.auth.listActivity(userId, query.limit);
  }
}

function requireSession(request: AuthenticatedRequest): {
  userId: string;
  sessionId: string;
} {
  if (!request.currentUser || !request.sessionId) {
    throw new UnauthorizedException();
  }
  return { userId: request.currentUser.id, sessionId: request.sessionId };
}
