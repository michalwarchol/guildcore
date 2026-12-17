import { Injectable, Logger } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { NotificationBroadcaster } from './notification-broadcaster';
import {
  NOTIFICATION_PAGE_SIZE,
  decodeNotificationCursor,
  encodeNotificationCursor,
} from './notification-cursor';
import type {
  NotificationListResponseDto,
  NotificationResponseDto,
} from './notification.dto';
import type { Notification } from './notification.entity';
import {
  NotificationsRepository,
  type NewNotification,
} from './notifications.repository';

export type { NewNotification } from './notifications.repository';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly broadcaster: NotificationBroadcaster,
  ) {}

  /**
   * Saves notifications inside the caller's transaction. Pass the result to
   * publishCreated() once that transaction has committed.
   */
  createWith(
    manager: EntityManager,
    inputs: NewNotification[],
  ): Promise<Notification[]> {
    return this.notifications.insertWith(manager, inputs);
  }

  /**
   * Pushes new notifications to their users. A failure is logged, not
   * thrown: the write it follows has already committed, and clients reload
   * the list when they reconnect.
   */
  async publishCreated(created: readonly Notification[]): Promise<void> {
    for (const notification of created) {
      try {
        const unreadCount = await this.notifications.unreadCount(
          notification.userId,
        );
        this.broadcaster.created(notification.userId, {
          notification: toResponse(notification),
          unreadCount,
        });
      } catch {
        this.logger.warn('Could not publish a notification');
      }
    }
  }

  /** Drops what a user was told about a guild they are no longer in. */
  removeForMemberWith(
    manager: EntityManager,
    guildId: string,
    userId: string,
  ): Promise<void> {
    return this.notifications.deleteForMemberWith(manager, guildId, userId);
  }

  async list(
    userId: string,
    cursorValue?: string,
  ): Promise<NotificationListResponseDto> {
    const cursor = decodeNotificationCursor(cursorValue);
    const [rows, unreadCount] = await Promise.all([
      this.notifications.page(userId, cursor, NOTIFICATION_PAGE_SIZE),
      this.notifications.unreadCount(userId),
    ]);
    const page = rows.slice(0, NOTIFICATION_PAGE_SIZE);
    const last = page.at(-1);
    return {
      notifications: page.map(toResponse),
      unreadCount,
      nextCursor:
        rows.length > NOTIFICATION_PAGE_SIZE && last
          ? encodeNotificationCursor(last.createdAt, last.id)
          : null,
    };
  }

  /**
   * Marks the caller's notifications read up to one they have seen. Retries
   * and unknown ids change nothing, and then nothing is pushed.
   */
  async markRead(userId: string, throughId: string): Promise<void> {
    const changed = await this.notifications.markReadThrough(
      userId,
      throughId.toLowerCase(),
    );
    if (changed === 0) {
      return;
    }
    try {
      this.broadcaster.read(userId, {
        unreadCount: await this.notifications.unreadCount(userId),
      });
    } catch {
      this.logger.warn('Could not publish a notification read');
    }
  }
}

export function toResponse(
  notification: Notification,
): NotificationResponseDto {
  return {
    id: notification.id,
    type: notification.type,
    createdAt: notification.createdAt.toISOString(),
    read: notification.readAt !== null,
    guildId: notification.guildId,
    channelId: notification.channelId,
    messageId: notification.messageId,
    eventId: notification.eventId,
    actorId: notification.actorId,
    data: notification.data,
  };
}
