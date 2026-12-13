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
import { UsersService } from '../users/users.service';
import { MessageBroadcaster } from './message-broadcaster';
import {
  clampMessageLimit,
  decodeMessageCursor,
  encodeMessageCursor,
} from './message-cursor';
import {
  MessageAuthorResponseDto,
  MessagePageResponseDto,
  MessageResponseDto,
  toMessageAuthor,
  toMessageResponse,
} from './message.dto';
import { EventPart, Message } from './message.entity';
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
  ) {}

  async list(
    userId: string,
    channelId: string,
    cursorRaw: string | undefined,
    limitRaw: string | undefined,
  ): Promise<MessagePageResponseDto> {
    const channel = await this.access.requireTextChannel(channelId);
    const granted = await this.permissions(
      userId,
      channel,
      'Channel not found',
    );
    this.assertView(granted);
    const limit = clampMessageLimit(limitRaw);
    const cursor =
      cursorRaw === undefined ? null : decodeMessageCursor(cursorRaw);
    if (cursorRaw !== undefined && !cursor) {
      throw new BadRequestException('Invalid cursor');
    }
    const rows = await this.messages.history(channel.id, cursor, limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      messages: await this.responses(page),
      nextCursor:
        rows.length > limit && last
          ? encodeMessageCursor(last.createdAt, last.id)
          : null,
    };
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
    const inserted = await this.messages.insert({
      channelId: channel.id,
      authorId: userId,
      clientMessageId,
      parts,
    });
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
      this.broadcaster.created(message);
    }
    return { message, created: inserted.created };
  }

  async update(
    userId: string,
    messageId: string,
    parts: unknown,
  ): Promise<MessageResponseDto> {
    const { message, granted } = await this.loadVisible(userId, messageId);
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
    const saved = await this.messages.save(message);
    const [response] = await this.responses([saved]);
    this.broadcaster.updated(response);
    return response;
  }

  async remove(userId: string, messageId: string): Promise<void> {
    const { message, granted } = await this.loadVisible(userId, messageId);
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
    const saved = await this.messages.save(message);
    await this.purge(keys);
    const [response] = await this.responses([saved]);
    this.broadcaster.deleted(response);
  }

  /**
   * Inserts the message that announces an event, inside the caller's
   * transaction. Call announceCreated() once that transaction commits.
   */
  createEventMessage(
    manager: EntityManager,
    input: {
      channelId: string;
      authorId: string;
      clientMessageId: string | null;
      part: EventPart;
    },
  ): Promise<Message> {
    return this.messages.insertWith(manager, {
      channelId: input.channelId,
      authorId: input.authorId,
      clientMessageId: input.clientMessageId,
      parts: [input.part],
    });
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

  announceCreated(message: MessageResponseDto): void {
    this.broadcaster.created(message);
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
  ): Promise<{ message: Message; granted: number }> {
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
    return { message, granted };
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
    const authors = await this.users.findByIds(
      messages.map((message) => message.authorId),
    );
    const byId = new Map(authors.map((author) => [author.id, author]));
    return Promise.all(
      messages.map((message) => {
        const author = byId.get(message.authorId);
        if (!author) {
          throw new NotFoundException('Message not found');
        }
        return toMessageResponse(message, author, this.images);
      }),
    );
  }
}
