import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { ChannelAccessService } from '../channels/channel-access.service';
import {
  canManageMembers,
  hasPermission,
  Permission,
} from '../guilds/permissions';
import { GuildsService } from '../guilds/guilds.service';
import {
  MessageAuthorResponseDto,
  MessageResponseDto,
  toMessageAuthor,
} from '../messages/message.dto';
import { EventPart, Message } from '../messages/message.entity';
import { MessagesService } from '../messages/messages.service';
import { UsersService } from '../users/users.service';
import { EventBroadcaster } from './event-broadcaster';
import {
  CreateEventRequestDto,
  CreateEventResponseDto,
  EventResponseDto,
} from './event.dto';
import { GuildEvent } from './event.entity';
import { EventsRepository } from './events.repository';

const MINUTE_MS = 60_000;
/** Events further ahead than this are almost always a typo in the year. */
export const EVENT_MAX_LEAD_DAYS = 365;

export interface EventWriteResult {
  body: CreateEventResponseDto;
  created: boolean;
}

@Injectable()
export class EventsService {
  constructor(
    private readonly access: ChannelAccessService,
    private readonly guilds: GuildsService,
    private readonly users: UsersService,
    private readonly images: StoredImages,
    private readonly messages: MessagesService,
    private readonly events: EventsRepository,
    private readonly broadcaster: EventBroadcaster,
  ) {}

  async create(
    userId: string,
    channelId: string,
    input: CreateEventRequestDto,
    now: Date = new Date(),
  ): Promise<EventWriteResult> {
    const channel = await this.access.requireTextChannel(channelId);
    const granted = await this.guilds.permissionsFor(userId, channel.guildId);
    if (granted === null) {
      throw new NotFoundException('Channel not found');
    }
    if (
      !hasPermission(granted, Permission.VIEW_CHANNEL) ||
      !hasPermission(granted, Permission.SEND_MESSAGES)
    ) {
      throw new ForbiddenException('Missing permission');
    }
    const clientMessageId = input.clientMessageId ?? null;
    if (clientMessageId) {
      const replay = await this.replay(userId, channel.id, clientMessageId);
      if (replay) {
        return replay;
      }
    }
    const startsAt = parseStart(input.startsAt, now);
    const endsAt = new Date(
      startsAt.getTime() + input.durationMinutes * MINUTE_MS,
    );
    const name = input.name.trim();
    const description = (input.description ?? '').trim();

    let saved: { event: GuildEvent; message: Message };
    try {
      saved = await this.events.transaction(async (manager) => {
        const event = await this.events.insertWith(manager, {
          guildId: channel.guildId,
          channelId: channel.id,
          creatorId: userId,
          name,
          description,
          startsAt,
          durationMinutes: input.durationMinutes,
          endsAt,
          maxSlots: input.maxSlots,
        });
        const part: EventPart = {
          type: 'event',
          eventId: event.id,
          name,
          description,
          startsAt: startsAt.toISOString(),
          durationMinutes: input.durationMinutes,
          maxSlots: input.maxSlots,
        };
        const message = await this.messages.createEventMessage(manager, {
          channelId: channel.id,
          authorId: userId,
          clientMessageId,
          part,
        });
        return {
          event: await this.events.linkMessageWith(manager, event, message.id),
          message,
        };
      });
    } catch (error) {
      // A concurrent retry with the same clientMessageId committed first.
      if (clientMessageId && isUniqueViolation(error)) {
        const replay = await this.replay(userId, channel.id, clientMessageId);
        if (replay) {
          return replay;
        }
      }
      throw error;
    }

    const message = await this.messages.toResponse(saved.message);
    const [event] = await this.responses([saved.event]);
    this.messages.announceCreated(message);
    this.broadcaster.created(event);
    return { body: { event, message }, created: true };
  }

  async listUpcoming(
    userId: string,
    guildId: string,
    now: Date = new Date(),
  ): Promise<EventResponseDto[]> {
    await this.assertCanSeeGuildEvents(userId, guildId);
    return this.responses(await this.events.upcoming(guildId, now));
  }

  async assertCanSeeGuildEvents(
    userId: string,
    guildId: string,
  ): Promise<void> {
    const granted = await this.guilds.permissionsFor(userId, guildId);
    if (granted === null) {
      throw new NotFoundException('Guild not found');
    }
    if (!hasPermission(granted, Permission.VIEW_CHANNEL)) {
      throw new ForbiddenException('Missing permission');
    }
  }

  async get(userId: string, eventId: string): Promise<EventResponseDto> {
    const { event } = await this.loadVisible(userId, eventId);
    const [response] = await this.responses([event]);
    return response;
  }

  async join(
    userId: string,
    eventId: string,
    now: Date = new Date(),
  ): Promise<EventResponseDto> {
    await this.loadVisible(userId, eventId);
    const outcome = await this.events.join(eventId, userId, now);
    switch (outcome) {
      case 'missing':
        throw new NotFoundException('Event not found');
      case 'ended':
        throw new ConflictException('Event has ended');
      case 'full':
        throw new ConflictException('Event is full');
      case 'already':
        return this.get(userId, eventId);
      case 'joined':
        return this.announceUpdated(userId, eventId);
    }
  }

  async leave(
    userId: string,
    eventId: string,
    now: Date = new Date(),
  ): Promise<EventResponseDto> {
    await this.loadVisible(userId, eventId);
    const outcome = await this.events.leave(eventId, userId, now);
    switch (outcome) {
      case 'missing':
        throw new NotFoundException('Event not found');
      case 'ended':
        throw new ConflictException('Event has ended');
      case 'absent':
        return this.get(userId, eventId);
      case 'left':
        return this.announceUpdated(userId, eventId);
    }
  }

  async remove(userId: string, eventId: string): Promise<void> {
    const { event, granted } = await this.loadVisible(userId, eventId);
    if (event.creatorId !== userId && !canManageMembers(granted)) {
      throw new ForbiddenException('Missing permission');
    }
    const removedMessage = await this.events.transaction(async (manager) => {
      await this.events.deleteWith(manager, event.id);
      return event.messageId
        ? this.messages.removeEventMessage(manager, event.messageId)
        : null;
    });
    if (removedMessage) {
      this.messages.announceDeleted(
        await this.messages.toResponse(removedMessage),
      );
    }
    this.broadcaster.deleted({
      id: event.id,
      guildId: event.guildId,
      channelId: event.channelId,
    });
  }

  private async announceUpdated(
    userId: string,
    eventId: string,
  ): Promise<EventResponseDto> {
    const response = await this.get(userId, eventId);
    this.broadcaster.updated(response);
    return response;
  }

  private async replay(
    userId: string,
    channelId: string,
    clientMessageId: string,
  ): Promise<EventWriteResult | null> {
    const existing = await this.messages.findByClientId(
      userId,
      clientMessageId,
    );
    if (!existing) {
      return null;
    }
    if (existing.channelId !== channelId) {
      throw new ConflictException(
        'clientMessageId was already used in another channel',
      );
    }
    const event = await this.events.findByMessageId(existing.id);
    if (!event) {
      throw new ConflictException(
        'clientMessageId was already used for another message',
      );
    }
    const message: MessageResponseDto =
      await this.messages.toResponse(existing);
    const [response] = await this.responses([event]);
    return { body: { event: response, message }, created: false };
  }

  private async loadVisible(
    userId: string,
    eventId: string,
  ): Promise<{ event: GuildEvent; granted: number }> {
    const event = await this.events.findById(eventId);
    if (!event) {
      throw new NotFoundException('Event not found');
    }
    const granted = await this.guilds.permissionsFor(userId, event.guildId);
    if (granted === null) {
      throw new NotFoundException('Event not found');
    }
    if (!hasPermission(granted, Permission.VIEW_CHANNEL)) {
      throw new ForbiddenException('Missing permission');
    }
    return { event, granted };
  }

  private async responses(events: GuildEvent[]): Promise<EventResponseDto[]> {
    if (events.length === 0) {
      return [];
    }
    const participants = await this.events.participantsOf(
      events.map((event) => event.id),
    );
    const userIds = new Set<string>([
      ...events.map((event) => event.creatorId),
      ...participants.map((participant) => participant.userId),
    ]);
    const users = await this.users.findByIds([...userIds]);
    const authors = new Map<string, MessageAuthorResponseDto>(
      await Promise.all(
        users.map(
          async (user) =>
            [user.id, await toMessageAuthor(user, this.images)] as const,
        ),
      ),
    );
    return events.map((event) => {
      const creator = authors.get(event.creatorId);
      if (!creator) {
        throw new NotFoundException('Event not found');
      }
      return {
        id: event.id,
        guildId: event.guildId,
        channelId: event.channelId,
        messageId: event.messageId,
        creator,
        name: event.name,
        description: event.description,
        startsAt: event.startsAt.toISOString(),
        durationMinutes: event.durationMinutes,
        endsAt: event.endsAt.toISOString(),
        maxSlots: event.maxSlots,
        participants: participants
          .filter((participant) => participant.eventId === event.id)
          .flatMap((participant) => {
            const author = authors.get(participant.userId);
            return author ? [author] : [];
          }),
        createdAt: event.createdAt.toISOString(),
      };
    });
  }
}

function parseStart(raw: string, now: Date): Date {
  const startsAt = new Date(raw);
  if (Number.isNaN(startsAt.getTime())) {
    throw new BadRequestException('startsAt must be a valid date');
  }
  if (startsAt.getTime() <= now.getTime()) {
    throw new BadRequestException('Event must start in the future');
  }
  const latest = now.getTime() + EVENT_MAX_LEAD_DAYS * 24 * 60 * MINUTE_MS;
  if (startsAt.getTime() > latest) {
    throw new BadRequestException(
      `Event must start within ${EVENT_MAX_LEAD_DAYS} days`,
    );
  }
  return startsAt;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === '23505'
  );
}
