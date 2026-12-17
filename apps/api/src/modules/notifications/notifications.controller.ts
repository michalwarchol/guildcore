import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { User } from '../users/user.entity';
import {
  MarkNotificationsReadRequestDto,
  NotificationListResponseDto,
} from './notification.dto';
import { NotificationsService } from './notifications.service';

const READ_RATE_LIMIT = 60;
const READ_RATE_WINDOW_MS = 60_000;

@ApiTags('notifications')
@ApiCookieAuth('guildcore.session')
@Controller('notifications')
@UseGuards(SessionAuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: "The caller's notifications, newest first",
    description:
      'Returns the newest page and the unread count. `cursor` loads older notifications.',
  })
  @ApiQuery({ name: 'cursor', required: false, description: 'A nextCursor' })
  @ApiOkResponse({ type: NotificationListResponseDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  list(
    @CurrentUser() user: User,
    @Query('cursor') cursor?: string,
  ): Promise<NotificationListResponseDto> {
    return this.notifications.list(user.id, cursor);
  }

  @Post('read')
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
    summary: 'Mark notifications read up to one the caller has seen',
    description:
      'Clients call this when the notification list is opened. Notifications newer than `throughId` stay unread.',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  markRead(
    @CurrentUser() user: User,
    @Body() body: MarkNotificationsReadRequestDto,
  ): Promise<void> {
    return this.notifications.markRead(user.id, body.throughId);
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
