import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { StoredImages } from '../../storage/stored-images.service';
import { ChannelAccessService } from '../channels/channel-access.service';
import { Channel } from '../channels/channel.entity';
import { Permission, hasPermission } from '../guilds/permissions';
import { GuildsService } from '../guilds/guilds.service';
import { MentionsService } from '../mentions/mentions.service';
import { ReadStateService } from '../read-state/read-state.service';
import { UsersService } from '../users/users.service';
import { MessageBroadcaster } from './message-broadcaster';
import {
  clampMessageLimit,
  decodeMessageCursor,
  encodeMessageCursor,
  type MessageCursor,
} from './message-cursor';
import {
  MessageAuthorResponseDto,
  MessagePageResponseDto,
  MessageResponseDto,
  PinnedMessagesResponseDto,
  toMessageAuthor,
  toMessageResponse,
} from './message.dto';
import { EventPart, MAX_PINNED_MESSAGES, Message } from './message.entity';
import {
  assertTextParts,
  buildCreateParts,
  fileKeys,
  hasEventPart,
  MessageUploads,
  withText,
} from './message-parts';
import { MessagesRepository } from './messages.repository';

export interface MessageWriteResult {
  message: MessageResponseDto;
  created: boolean;
}

@Injectable()
export class MessagesService {
  private readonly logger = new Logger(MessagesService.name);

  constructor(
    private readonly access: ChannelAccessService,
    private readonly guilds: GuildsService,
    private readonly users: UsersService,
    private readonly images: StoredImages,
    private readonly messages: MessagesRepository,
    private readonly broadcaster: MessageBroadcaster,
    private readonly mentions: MentionsService,
    private readonly readState: ReadStateService,
  ) {}

  async list(
    userId: string,
    channelId: string,
    query: MessageListQuery,
  ): Promise<MessagePageResponseDto> {
    const channel = await this.access.requireTextChannel(channelId);
    const granted = await this.permissions(
      userId,
      channel,
      'Channel not found',
    );
    this.assertView(granted);
    const limit = clampMessageLimit(query.limit);
    const given = [query.cursor, query.after, query.around].filter(
      (value) => value !== undefined,
    );
    if (given.length > 1) {
      throw new BadRequestException('Use only one of cursor, after and around');
    }
    if (query.around !== undefined) {
      return this.window(channel.id, query.around, limit);
    }
    if (query.after !== undefined) {
      return this.newerPage(channel.id, readCursor(query.after), limit);
    }
    const cursor = query.cursor === undefined ? null : readCursor(query.cursor);
    const rows = await this.messages.history(channel.id, cursor, limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      messages: await this.responses(page),
      nextCursor: rows.length > limit && last ? cursorOf(last) : null,
      newerCursor: null,
    };
  }

  async listPins(
    userId: string,
    channelId: string,
  ): Promise<PinnedMessagesResponseDto> {
    const channel = await this.access.requireTextChannel(channelId);
    const granted = await this.permissions(
      userId,
      channel,
      'Channel not found',
    );
    this.assertView(granted);
    return {
      messages: await this.responses(await this.messages.pins(channel.id)),
    };
  }

  async pin(userId: string, messageId: string): Promise<MessageResponseDto> {
    const { message, granted } = await this.loadVisible(userId, messageId);
    this.assertCanPin(granted, message);
    const result = await this.messages.pin(message.id, userId);
    if (result.status === 'deleted') {
      throw new ConflictException('Message is deleted');
    }
    if (result.status === 'full') {
      throw new ConflictException(
        `This channel already has ${MAX_PINNED_MESSAGES} pinned messages`,
      );
    }
    const response = await this.toResponse(result.message);
    if (result.changed) {
      this.broadcaster.updated(response);
    }
    return response;
  }

  async unpin(userId: string, messageId: string): Promise<MessageResponseDto> {
    const { message, granted } = await this.loadVisible(userId, messageId);
    this.assertCanPin(granted, message);
    if (!message.pinnedAt) {
      return this.toResponse(message);
    }
    message.pinnedAt = null;
    message.pinnedById = null;
    const response = await this.toResponse(await this.messages.save(message));
    this.broadcaster.updated(response);
    return response;
  }

  async create(
    userId: string,
    channelId: string,
    input: { clientMessageId?: string; parts?: unknown },
    uploads: MessageUploads = { images: [], attachments: [] },
  ): Promise<MessageWriteResult> {
    const channel = await this.access.requireTextChannel(channelId);
    const granted = await this.permissions(
      userId,
      channel,
      'Channel not found',
    );
    this.assertView(granted);
    const parts = buildCreateParts(input.parts, uploads);
    const clientMessageId = input.clientMessageId ?? null;
    if (clientMessageId) {
      const replay = await this.replay(userId, channel.id, clientMessageId);
      if (replay) {
        await this.purge(fileKeys(parts));
        return replay;
      }
    }
    if (!hasPermission(granted, Permission.SEND_MESSAGES)) {
      throw new ForbiddenException('Missing permission');
    }
    let mentioned: string[] = [];
    const inserted = await this.messages.insert(
      { channelId: channel.id, authorId: userId, clientMessageId, parts },
      async (manager, message) => {
        mentioned = await this.mentions.syncWith(manager, message, channel);
        // The author has read their own message.
        await this.readState.advanceWith(manager, userId, message);
      },
    );
    if (inserted.message.channelId !== channel.id) {
      throw new ConflictException(
        'clientMessageId was already used in another channel',
      );
    }
    if (!inserted.created) {
      // A concurrent request with the same clientMessageId won: keep its files, not ours.
      await this.purge(fileKeys(parts));
    }
    const [message] = await this.responses([inserted.message]);
    if (inserted.created) {
      this.announceCreated(message, channel.guildId);
      await this.mentions.publishCounts(mentioned, channel);
    }
    return { message, created: inserted.created };
  }

  async update(
    userId: string,
    messageId: string,
    parts: unknown,
  ): Promise<MessageResponseDto> {
    const { message, granted, channel } = await this.loadVisible(
      userId,
      messageId,
    );
    if (message.authorId !== userId) {
      throw new ForbiddenException('Missing permission');
    }
    if (!hasPermission(granted, Permission.SEND_MESSAGES)) {
      throw new ForbiddenException('Missing permission');
    }
    if (message.deletedAt) {
      throw new ConflictException('Message is deleted');
    }
    if (hasEventPart(message.parts)) {
      throw new ConflictException('Event messages cannot be edited');
    }
    message.parts = withText(message.parts, assertTextParts(parts));
    message.editedAt = new Date();
    let changed: string[] = [];
    const saved = await this.messages.save(message, async (manager, row) => {
      changed = await this.mentions.syncWith(manager, row, channel);
    });
    const [response] = await this.responses([saved]);
    this.broadcaster.updated(response);
    await this.mentions.publishCounts(changed, channel);
    return response;
  }

  async remove(userId: string, messageId: string): Promise<void> {
    const { message, granted, channel } = await this.loadVisible(
      userId,
      messageId,
    );
    const isAuthor = message.authorId === userId;
    const isAdmin = hasPermission(granted, Permission.ADMINISTRATOR);
    if (!isAuthor && !isAdmin) {
      throw new ForbiddenException('Missing permission');
    }
    if (message.deletedAt) {
      return;
    }
    if (hasEventPart(message.parts)) {
      // The event owns this message: removing it goes through DELETE /events/:id.
      throw new ConflictException('Remove the event instead');
    }
    const keys = fileKeys(message.parts);
    message.parts = [];
    message.deletedAt = new Date();
    message.pinnedAt = null;
    message.pinnedById = null;
    let changed: string[] = [];
    // A removed message no longer counts as a mention for anyone.
    const saved = await this.messages.save(message, async (manager, row) => {
      changed = await this.mentions.syncWith(manager, row, channel);
    });
    await this.purge(keys);
    const [response] = await this.responses([saved]);
    this.broadcaster.deleted(response);
    await this.mentions.publishCounts(changed, channel);
  }

  /**
   * Inserts the message that announces an event, inside the caller's
   * transaction. Call announceCreated() once that transaction commits.
   */
  async createEventMessage(
    manager: EntityManager,
    input: {
      channelId: string;
      authorId: string;
      clientMessageId: string | null;
      part: EventPart;
    },
  ): Promise<Message> {
    const message = await this.messages.insertWith(manager, {
      channelId: input.channelId,
      authorId: input.authorId,
      clientMessageId: input.clientMessageId,
      parts: [input.part],
    });
    await this.readState.advanceWith(manager, input.authorId, message);
    return message;
  }

  /**
   * Rewrites the card of an event's message inside the caller's transaction
   * and marks it edited. Call announceUpdated() once that commits.
   */
  updateEventMessage(
    manager: EntityManager,
    messageId: string,
    part: EventPart,
  ): Promise<Message | null> {
    return this.messages.updateEventPartWith(manager, messageId, part);
  }

  /** Soft-deletes an event's message inside the caller's transaction. */
  removeEventMessage(
    manager: EntityManager,
    messageId: string,
  ): Promise<Message | null> {
    return this.messages.softDeleteWith(manager, messageId);
  }

  findByClientId(
    authorId: string,
    clientMessageId: string,
  ): Promise<Message | null> {
    return this.messages.findByClientId(authorId, clientMessageId);
  }

  async toResponse(message: Message): Promise<MessageResponseDto> {
    const [response] = await this.responses([message]);
    return response;
  }

  /** Tells the channel, and the guild's sidebars, about a committed message. */
  announceCreated(message: MessageResponseDto, guildId: string): void {
    this.broadcaster.created(message);
    this.readState.announceActivity({
      guildId,
      channelId: message.channelId,
      messageId: message.id,
      createdAt: message.createdAt,
      authorId: message.author?.id ?? null,
    });
  }

  announceUpdated(message: MessageResponseDto): void {
    this.broadcaster.updated(message);
  }

  announceDeleted(message: MessageResponseDto): void {
    this.broadcaster.deleted(message);
  }

  async assertCanRead(userId: string, channelId: string): Promise<string> {
    const channel = await this.access.requireTextChannel(channelId);
    const granted = await this.permissions(
      userId,
      channel,
      'Channel not found',
    );
    this.assertView(granted);
    return channel.id;
  }

  async typingAuthor(
    userId: string,
    channelId: string,
  ): Promise<MessageAuthorResponseDto> {
    const channel = await this.access.requireTextChannel(channelId);
    const granted = await this.permissions(
      userId,
      channel,
      'Channel not found',
    );
    this.assertView(granted);
    if (!hasPermission(granted, Permission.SEND_MESSAGES)) {
      throw new ForbiddenException('Missing permission');
    }
    const [user] = await this.users.findByIds([userId]);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return toMessageAuthor(user, this.images);
  }

  private async purge(keys: string[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }
    const failed = await this.images.discardMany(keys);
    if (failed.length > 0) {
      this.logger.warn(
        `Could not delete ${failed.length} message file(s): ${failed.join(', ')}`,
      );
    }
  }

  /** About `limit` messages centred on one, for jumping to it in history. */
  private async window(
    channelId: string,
    messageId: string,
    limit: number,
  ): Promise<MessagePageResponseDto> {
    const target = await this.messages.findById(messageId);
    if (!target || target.channelId !== channelId) {
      throw new NotFoundException('Message not found');
    }
    const anchor = { createdAt: target.createdAt.toISOString(), id: target.id };
    const olderCount = Math.floor((limit - 1) / 2);
    const newerCount = limit - 1 - olderCount;
    const [older, newer] = await Promise.all([
      this.messages.history(channelId, anchor, olderCount + 1),
      this.messages.newer(channelId, anchor, newerCount + 1),
    ]);
    const olderPage = older.slice(0, olderCount);
    const newerPage = newer.slice(0, newerCount);
    const oldest = olderPage.at(-1) ?? target;
    const newest = newerPage.at(-1) ?? target;
    return {
      messages: await this.responses([
        ...newerPage.slice().reverse(),
        target,
        ...olderPage,
      ]),
      nextCursor: older.length > olderCount ? cursorOf(oldest) : null,
      newerCursor: newer.length > newerCount ? cursorOf(newest) : null,
    };
  }

  private async newerPage(
    channelId: string,
    cursor: MessageCursor,
    limit: number,
  ): Promise<MessagePageResponseDto> {
    const rows = await this.messages.newer(channelId, cursor, limit + 1);
    const page = rows.slice(0, limit);
    const newest = page.at(-1);
    return {
      messages: await this.responses(page.slice().reverse()),
      nextCursor: null,
      newerCursor: rows.length > limit && newest ? cursorOf(newest) : null,
    };
  }

  /** Pinning needs the same rights as sending; deleted messages stay out. */
  private assertCanPin(granted: number, message: Message): void {
    if (!hasPermission(granted, Permission.SEND_MESSAGES)) {
      throw new ForbiddenException('Missing permission');
    }
    if (message.deletedAt) {
      throw new ConflictException('Message is deleted');
    }
  }

  private async replay(
    userId: string,
    channelId: string,
    clientMessageId: string,
  ): Promise<MessageWriteResult | null> {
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
    const [message] = await this.responses([existing]);
    return { message, created: false };
  }

  private async loadVisible(
    userId: string,
    messageId: string,
  ): Promise<{ message: Message; granted: number; channel: Channel }> {
    const message = await this.messages.findById(messageId);
    if (!message) {
      throw new NotFoundException('Message not found');
    }
    let channel: Channel;
    try {
      channel = await this.access.requireTextChannel(message.channelId);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new NotFoundException('Message not found');
      }
      throw error;
    }
    const granted = await this.permissions(
      userId,
      channel,
      'Message not found',
    );
    this.assertView(granted);
    return { message, granted, channel };
  }

  private async permissions(
    userId: string,
    channel: Channel,
    hidden: string,
  ): Promise<number> {
    const granted = await this.guilds.permissionsFor(userId, channel.guildId);
    if (granted === null) {
      throw new NotFoundException(hidden);
    }
    return granted;
  }

  private assertView(granted: number): void {
    if (!hasPermission(granted, Permission.VIEW_CHANNEL)) {
      throw new ForbiddenException('Missing permission');
    }
  }

  private async responses(messages: Message[]): Promise<MessageResponseDto[]> {
    const userIds = new Set<string>();
    for (const message of messages) {
      if (message.authorId) {
        userIds.add(message.authorId);
      }
      if (message.pinnedById) {
        userIds.add(message.pinnedById);
      }
    }
    const users = await this.users.findByIds([...userIds]);
    const byId = new Map(users.map((user) => [user.id, user]));
    const lookup = (id: string | null) => (id ? (byId.get(id) ?? null) : null);
    return Promise.all(
      messages.map((message) =>
        toMessageResponse(
          message,
          lookup(message.authorId),
          lookup(message.pinnedById),
          this.images,
        ),
      ),
    );
  }
}

export interface MessageListQuery {
  cursor?: string;
  after?: string;
  around?: string;
  limit?: string;
}

function readCursor(value: string): MessageCursor {
  const cursor = decodeMessageCursor(value);
  if (!cursor) {
    throw new BadRequestException('Invalid cursor');
  }
  return cursor;
}

function cursorOf(message: Message): string {
  return encodeMessageCursor(message.createdAt, message.id);
}
