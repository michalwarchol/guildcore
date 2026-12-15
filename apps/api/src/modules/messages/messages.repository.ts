import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  IsNull,
  Not,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { MessageCursor } from './message-cursor';
import {
  EventPart,
  MAX_PINNED_MESSAGES,
  MESSAGE_KIND_USER,
  Message,
  MessagePart,
} from './message.entity';

export interface NewMessage {
  channelId: string;
  authorId: string;
  clientMessageId: string | null;
  parts: MessagePart[];
}

export interface InsertedMessage {
  message: Message;
  created: boolean;
}

/** Runs inside the write's transaction, so its changes commit with it. */
export type AfterWrite = (
  manager: EntityManager,
  message: Message,
) => Promise<void>;

export type PinResult =
  | { status: 'pinned'; message: Message; changed: boolean }
  | { status: 'deleted' }
  | { status: 'full' };

@Injectable()
export class MessagesRepository {
  constructor(
    @InjectRepository(Message)
    private readonly messages: Repository<Message>,
    private readonly dataSource: DataSource,
  ) {}

  findById(id: string): Promise<Message | null> {
    return this.messages.findOne({ where: { id } });
  }

  findByClientId(
    authorId: string,
    clientMessageId: string,
  ): Promise<Message | null> {
    return this.messages.findOne({ where: { authorId, clientMessageId } });
  }

  history(
    channelId: string,
    cursor: MessageCursor | null,
    limit: number,
  ): Promise<Message[]> {
    const query = this.messages
      .createQueryBuilder('message')
      .where('message.channelId = :channelId', { channelId })
      .orderBy('message.createdAt', 'DESC')
      .addOrderBy('message.id', 'DESC')
      .take(limit);
    if (cursor) {
      query.andWhere(
        '(message.createdAt < :createdAt OR (message.createdAt = :createdAt AND message.id < :id))',
        { createdAt: new Date(cursor.createdAt), id: cursor.id },
      );
    }
    return query.getMany();
  }

  /** Messages after the cursor, oldest first: the reverse of history(). */
  newer(
    channelId: string,
    cursor: MessageCursor,
    limit: number,
  ): Promise<Message[]> {
    return this.messages
      .createQueryBuilder('message')
      .where('message.channelId = :channelId', { channelId })
      .andWhere(
        '(message.createdAt > :createdAt OR (message.createdAt = :createdAt AND message.id > :id))',
        { createdAt: new Date(cursor.createdAt), id: cursor.id },
      )
      .orderBy('message.createdAt', 'ASC')
      .addOrderBy('message.id', 'ASC')
      .take(limit)
      .getMany();
  }

  /** Pinned messages of a channel, most recently pinned first. */
  pins(channelId: string): Promise<Message[]> {
    return this.messages.find({
      where: { channelId, pinnedAt: Not(IsNull()), deletedAt: IsNull() },
      order: { pinnedAt: 'DESC', id: 'DESC' },
      take: MAX_PINNED_MESSAGES,
    });
  }

  /**
   * Pins a message unless its channel is full. An advisory lock per channel
   * serializes pins, so two members cannot both take the last place.
   */
  pin(messageId: string, userId: string): Promise<PinResult> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Message);
      const message = await repository.findOne({
        where: { id: messageId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!message || message.deletedAt) {
        return { status: 'deleted' };
      }
      if (message.pinnedAt) {
        return { status: 'pinned', message, changed: false };
      }
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `message-pins:${message.channelId}`,
      ]);
      const pinned = await repository.count({
        where: {
          channelId: message.channelId,
          pinnedAt: Not(IsNull()),
          deletedAt: IsNull(),
        },
      });
      if (pinned >= MAX_PINNED_MESSAGES) {
        return { status: 'full' };
      }
      message.pinnedAt = new Date();
      message.pinnedById = userId;
      return {
        status: 'pinned',
        message: await repository.save(message),
        changed: true,
      };
    });
  }

  save(message: Message, after?: AfterWrite): Promise<Message> {
    if (!after) {
      return this.messages.save(message);
    }
    return this.dataSource.transaction(async (manager) => {
      const saved = await manager.getRepository(Message).save(message);
      await after(manager, saved);
      return saved;
    });
  }

  /** Inserts inside a transaction the caller owns; errors propagate to it. */
  insertWith(manager: EntityManager, input: NewMessage): Promise<Message> {
    const repository = manager.getRepository(Message);
    return repository.save(
      repository.create({
        channelId: input.channelId,
        authorId: input.authorId,
        clientMessageId: input.clientMessageId,
        kind: MESSAGE_KIND_USER,
        parts: input.parts,
        editedAt: null,
        deletedAt: null,
        pinnedAt: null,
        pinnedById: null,
      }),
    );
  }

  /** Replaces an event message's part; null when the message is gone. */
  async updateEventPartWith(
    manager: EntityManager,
    messageId: string,
    part: EventPart,
  ): Promise<Message | null> {
    const repository = manager.getRepository(Message);
    const message = await repository.findOne({ where: { id: messageId } });
    if (!message || message.deletedAt) {
      return null;
    }
    message.parts = [part];
    message.editedAt = new Date();
    return repository.save(message);
  }

  async softDeleteWith(
    manager: EntityManager,
    messageId: string,
  ): Promise<Message | null> {
    const repository = manager.getRepository(Message);
    const message = await repository.findOne({ where: { id: messageId } });
    if (!message || message.deletedAt) {
      return null;
    }
    message.parts = [];
    message.deletedAt = new Date();
    message.pinnedAt = null;
    message.pinnedById = null;
    return repository.save(message);
  }

  async insert(
    input: NewMessage,
    after?: AfterWrite,
  ): Promise<InsertedMessage> {
    try {
      const message = await this.dataSource.transaction(async (manager) => {
        const inserted = await this.insertWith(manager, input);
        await after?.(manager, inserted);
        return inserted;
      });
      return { message, created: true };
    } catch (error) {
      if (input.clientMessageId && isUniqueViolation(error)) {
        const existing = await this.findByClientId(
          input.authorId,
          input.clientMessageId,
        );
        if (existing) {
          return { message: existing, created: false };
        }
      }
      throw error;
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string } | undefined)?.code === '23505'
  );
}
