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
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../auth/current-user.decorator';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { User } from '../users/user.entity';
import {
  CreateEventRequestDto,
  CreateEventResponseDto,
  EventResponseDto,
  UpdateEventRequestDto,
  UpdateEventResponseDto,
} from './event.dto';
import { EventsService } from './events.service';

const EVENT_RATE_LIMIT = 10;
const EVENT_RATE_WINDOW_MS = 60_000;

@ApiTags('events')
@ApiCookieAuth('guildcore.session')
@Controller()
@UseGuards(SessionAuthGuard)
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Post('channels/:channelId/events')
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @Throttle({
    default: {
      limit: EVENT_RATE_LIMIT,
      ttl: EVENT_RATE_WINDOW_MS,
      getTracker: (request: Record<string, unknown>) =>
        userRateTracker(request),
    },
  })
  @ApiOperation({
    summary:
      'Create an event in a text channel; the creator joins it and a message announces it',
  })
  @ApiCreatedResponse({ type: CreateEventResponseDto })
  @ApiOkResponse({
    type: CreateEventResponseDto,
    description: 'Idempotent replay of clientMessageId',
  })
  @ApiBadRequestResponse({
    description: 'Invalid fields, or a start time in the past',
  })
  @ApiConflictResponse({
    description: 'clientMessageId was already used for something else',
  })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiTooManyRequestsResponse()
  async create(
    @CurrentUser() user: User,
    @Param('channelId', ParseUUIDPipe) channelId: string,
    @Body() body: CreateEventRequestDto,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.events.create(user.id, channelId, body);
    response
      .status(result.created ? HttpStatus.CREATED : HttpStatus.OK)
      .json(result.body);
  }

  @Get('guilds/:guildId/events')
  @ApiOperation({
    summary: 'List upcoming and ongoing events in a guild, soonest first',
  })
  @ApiOkResponse({ type: EventResponseDto, isArray: true })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  list(
    @CurrentUser() user: User,
    @Param('guildId', ParseUUIDPipe) guildId: string,
  ): Promise<EventResponseDto[]> {
    return this.events.listUpcoming(user.id, guildId);
  }

  @Get('events/:eventId')
  @ApiOperation({ summary: 'Get one event, including one that has ended' })
  @ApiOkResponse({ type: EventResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  get(
    @CurrentUser() user: User,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ): Promise<EventResponseDto> {
    return this.events.get(user.id, eventId);
  }

  @Patch('events/:eventId')
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @Throttle({
    default: {
      limit: EVENT_RATE_LIMIT,
      ttl: EVENT_RATE_WINDOW_MS,
      getTracker: (request: Record<string, unknown>) =>
        userRateTracker(request),
    },
  })
  @ApiOperation({
    summary:
      'Update your own event, or any event with Administrator or Manage Guild, before it starts; any change removes every participant except the creator',
  })
  @ApiOkResponse({ type: UpdateEventResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid fields, or a start time in the past',
  })
  @ApiConflictResponse({ description: 'The event has already started' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiTooManyRequestsResponse()
  update(
    @CurrentUser() user: User,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() body: UpdateEventRequestDto,
  ): Promise<UpdateEventResponseDto> {
    return this.events.update(user.id, eventId, body);
  }

  @Put('events/:eventId/participants/me')
  @UseGuards(CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({ summary: 'Join an event; joining twice changes nothing' })
  @ApiOkResponse({ type: EventResponseDto })
  @ApiConflictResponse({ description: 'The event is full or has ended' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  join(
    @CurrentUser() user: User,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ): Promise<EventResponseDto> {
    return this.events.join(user.id, eventId);
  }

  @Delete('events/:eventId/participants/me')
  @UseGuards(CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({ summary: 'Leave an event; leaving twice changes nothing' })
  @ApiOkResponse({ type: EventResponseDto })
  @ApiConflictResponse({ description: 'The event has ended' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  leave(
    @CurrentUser() user: User,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ): Promise<EventResponseDto> {
    return this.events.leave(user.id, eventId);
  }

  @Delete('events/:eventId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({
    summary:
      'Remove your own event, or any event with Administrator or Manage Guild; its message is removed too',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  remove(
    @CurrentUser() user: User,
    @Param('eventId', ParseUUIDPipe) eventId: string,
  ): Promise<void> {
    return this.events.remove(user.id, eventId);
  }
}

function userRateTracker(request: Record<string, unknown>): string {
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
