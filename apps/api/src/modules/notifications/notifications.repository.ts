import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Repository } from 'typeorm';
import type { NotificationCursor } from './notification-cursor';
import { Notification } from './notification.entity';

export type NewNotification = Omit<
  Notification,
  | 'id'
  | 'createdAt'
  | 'readAt'
  | 'channelId'
  | 'messageId'
  | 'eventId'
  | 'actorId'
> &
  Partial<
    Pick<Notification, 'channelId' | 'messageId' | 'eventId' | 'actorId'>
  >;

@Injectable()
export class NotificationsRepository {
  constructor(
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
  ) {}

  async insertWith(
    manager: EntityManager,
    rows: NewNotification[],
  ): Promise<Notification[]> {
    if (rows.length === 0) {
      return [];
    }
    const repository = manager.getRepository(Notification);
    return repository.save(
      rows.map((row) =>
        repository.create({
          channelId: null,
          messageId: null,
          eventId: null,
          actorId: null,
          ...row,
          readAt: null,
        }),
      ),
    );
  }

  async deleteForMemberWith(
    manager: EntityManager,
    guildId: string,
    userId: string,
  ): Promise<void> {
    await manager.getRepository(Notification).delete({ guildId, userId });
  }

  /** Newest first; one extra row tells whether an older page exists. */
  page(
    userId: string,
    cursor: NotificationCursor | null,
    limit: number,
  ): Promise<Notification[]> {
    const query = this.notifications
      .createQueryBuilder('notification')
      .where('notification.user_id = :userId', { userId })
      .orderBy('notification.created_at', 'DESC')
      .addOrderBy('notification.id', 'DESC')
      .take(limit + 1);
    if (cursor) {
      query.andWhere(
        '(notification.created_at, notification.id) < (:createdAt, :id)',
        cursor,
      );
    }
    return query.getMany();
  }

  unreadCount(userId: string): Promise<number> {
    return this.notifications.count({ where: { userId, readAt: IsNull() } });
  }

  /**
   * Marks the user's unread notifications up to and including `throughId`
   * read. An id that is not the user's matches nothing. Returns how many
   * changed.
   */
  async markReadThrough(userId: string, throughId: string): Promise<number> {
    const result = await this.notifications
      .createQueryBuilder()
      .update(Notification)
      .set({ readAt: () => 'now()' })
      .where('user_id = :userId AND read_at IS NULL', { userId })
      .andWhere(
        `(created_at, id) <= (
          SELECT "through"."created_at", "through"."id"
          FROM "notifications" AS "through"
          WHERE "through"."id" = :throughId AND "through"."user_id" = :userId
        )`,
        { throughId },
      )
      .execute();
    return result.affected ?? 0;
  }
}
