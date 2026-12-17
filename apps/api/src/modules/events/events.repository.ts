import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  MoreThan,
  Not,
  Repository,
} from 'typeorm';
import { EventParticipant } from './event-participant.entity';
import { GuildEvent } from './event.entity';

export interface NewEvent {
  guildId: string;
  channelId: string;
  creatorId: string;
  name: string;
  description: string;
  startsAt: Date;
  durationMinutes: number;
  endsAt: Date;
  maxSlots: number;
}

export type JoinOutcome = 'joined' | 'already' | 'full' | 'ended' | 'missing';

export type LeaveOutcome = 'left' | 'absent' | 'ended' | 'missing';

@Injectable()
export class EventsRepository {
  constructor(
    @InjectRepository(GuildEvent)
    private readonly events: Repository<GuildEvent>,
    @InjectRepository(EventParticipant)
    private readonly participants: Repository<EventParticipant>,
    private readonly dataSource: DataSource,
  ) {}

  transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(work);
  }

  findById(id: string): Promise<GuildEvent | null> {
    return this.events.findOne({ where: { id } });
  }

  findByMessageId(messageId: string): Promise<GuildEvent | null> {
    return this.events.findOne({ where: { messageId } });
  }

  upcoming(guildId: string, now: Date): Promise<GuildEvent[]> {
    return this.events.find({
      where: { guildId, endsAt: MoreThan(now) },
      order: { startsAt: 'ASC', id: 'ASC' },
    });
  }

  participantsOf(eventIds: string[]): Promise<EventParticipant[]> {
    if (eventIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.participants.find({
      where: { eventId: In(eventIds) },
      order: { joinedAt: 'ASC', userId: 'ASC' },
    });
  }

  async insertWith(
    manager: EntityManager,
    input: NewEvent,
  ): Promise<GuildEvent> {
    const repository = manager.getRepository(GuildEvent);
    const event = await repository.save(
      repository.create({ ...input, messageId: null }),
    );
    await manager
      .getRepository(EventParticipant)
      .insert({ eventId: event.id, userId: input.creatorId });
    return event;
  }

  async linkMessageWith(
    manager: EntityManager,
    event: GuildEvent,
    messageId: string,
  ): Promise<GuildEvent> {
    event.messageId = messageId;
    return manager.getRepository(GuildEvent).save(event);
  }

  saveWith(manager: EntityManager, event: GuildEvent): Promise<GuildEvent> {
    return manager.getRepository(GuildEvent).save(event);
  }

  /**
   * Clears the sign-ups; a creator who is not going is not added back.
   * Returns the users who were removed.
   */
  async removeOtherParticipantsWith(
    manager: EntityManager,
    eventId: string,
    creatorId: string | null,
  ): Promise<string[]> {
    const participants = manager.getRepository(EventParticipant);
    const where = creatorId ? { eventId, userId: Not(creatorId) } : { eventId };
    // The caller holds the event row lock, so no one joins in between.
    const removed = await participants.find({
      select: { userId: true },
      where,
    });
    await participants.delete(where);
    return removed.map((participant) => participant.userId);
  }

  async deleteWith(manager: EntityManager, id: string): Promise<void> {
    await manager.getRepository(GuildEvent).delete({ id });
  }

  /**
   * Locks the event row so two members cannot both take the last slot.
   */
  join(eventId: string, userId: string, now: Date): Promise<JoinOutcome> {
    return this.dataSource.transaction(async (manager) => {
      const event = await this.lockWith(manager, eventId);
      if (!event) {
        return 'missing';
      }
      if (event.endsAt <= now) {
        return 'ended';
      }
      const participants = manager.getRepository(EventParticipant);
      if (await participants.exists({ where: { eventId, userId } })) {
        return 'already';
      }
      const taken = await participants.count({ where: { eventId } });
      if (taken >= event.maxSlots) {
        return 'full';
      }
      await participants.insert({ eventId, userId });
      return 'joined';
    });
  }

  leave(eventId: string, userId: string, now: Date): Promise<LeaveOutcome> {
    return this.dataSource.transaction(async (manager) => {
      const event = await this.lockWith(manager, eventId);
      if (!event) {
        return 'missing';
      }
      if (event.endsAt <= now) {
        return 'ended';
      }
      const result = await manager
        .getRepository(EventParticipant)
        .delete({ eventId, userId });
      return result.affected ? 'left' : 'absent';
    });
  }

  /** Reads the event and holds its row until the transaction ends. */
  lockWith(
    manager: EntityManager,
    eventId: string,
  ): Promise<GuildEvent | null> {
    return manager
      .getRepository(GuildEvent)
      .createQueryBuilder('event')
      .setLock('pessimistic_write')
      .where('event.id = :eventId', { eventId })
      .getOne();
  }
}
