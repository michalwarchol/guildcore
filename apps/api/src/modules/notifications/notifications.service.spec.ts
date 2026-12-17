import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  NOTIFICATION_PAGE_SIZE,
  decodeNotificationCursor,
} from './notification-cursor';
import type { Notification } from './notification.entity';
import { NotificationsService } from './notifications.service';

const AT = new Date('2026-12-16T10:00:00.000Z');

function notification(
  index: number,
  overrides: Partial<Notification> = {},
): Notification {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    userId: 'ada',
    type: 'guild_joined',
    guildId: 'guild-1',
    channelId: null,
    messageId: null,
    eventId: null,
    actorId: null,
    data: { guildName: 'Night Raid' },
    createdAt: new Date(AT.getTime() - index * 1000),
    readAt: null,
    ...overrides,
  };
}

function setup() {
  const repository = {
    insertWith: jest.fn(),
    deleteForMemberWith: jest.fn().mockResolvedValue(undefined),
    page: jest.fn().mockResolvedValue([]),
    unreadCount: jest.fn().mockResolvedValue(3),
    markReadThrough: jest.fn().mockResolvedValue(2),
  };
  const broadcaster = { created: jest.fn(), read: jest.fn() };
  const service = new NotificationsService(
    repository as never,
    broadcaster as never,
  );
  return { service, repository, broadcaster };
}

describe('NotificationsService', () => {
  it('saves new notifications with the caller’s manager', async () => {
    const { service, repository } = setup();
    const manager = {} as EntityManager;
    const input = {
      userId: 'ada',
      type: 'guild_joined' as const,
      guildId: 'guild-1',
      data: { guildName: 'Night Raid' },
    };
    repository.insertWith.mockResolvedValue([notification(1)]);

    await expect(service.createWith(manager, [input])).resolves.toEqual([
      notification(1),
    ]);
    expect(repository.insertWith).toHaveBeenCalledWith(manager, [input]);
  });

  it('pushes each notification with its user’s whole unread count', async () => {
    const { service, broadcaster } = setup();
    await service.publishCreated([
      notification(1),
      notification(2, { userId: 'bob' }),
    ]);

    expect(broadcaster.created).toHaveBeenCalledTimes(2);
    expect(broadcaster.created).toHaveBeenCalledWith('ada', {
      notification: expect.objectContaining({
        id: notification(1).id,
        type: 'guild_joined',
        read: false,
        createdAt: notification(1).createdAt.toISOString(),
        data: { guildName: 'Night Raid' },
      }),
      unreadCount: 3,
    });
    expect(broadcaster.created).toHaveBeenCalledWith('bob', expect.anything());
  });

  it('logs instead of throwing when a push fails', async () => {
    const { service, repository, broadcaster } = setup();
    repository.unreadCount.mockRejectedValueOnce(new Error('down'));
    await expect(
      service.publishCreated([notification(1), notification(2)]),
    ).resolves.toBeUndefined();
    // The second one is still sent.
    expect(broadcaster.created).toHaveBeenCalledTimes(1);
  });

  it('lists the newest page and the unread count', async () => {
    const { service, repository } = setup();
    repository.page.mockResolvedValue([notification(1, { readAt: AT })]);

    const list = await service.list('ada');

    expect(repository.page).toHaveBeenCalledWith(
      'ada',
      null,
      NOTIFICATION_PAGE_SIZE,
    );
    expect(list).toEqual({
      notifications: [expect.objectContaining({ read: true })],
      unreadCount: 3,
      nextCursor: null,
    });
  });

  it('gives a cursor to the next page only when there is one', async () => {
    const { service, repository } = setup();
    const rows = Array.from({ length: NOTIFICATION_PAGE_SIZE + 1 }, (_, i) =>
      notification(i),
    );
    repository.page.mockResolvedValue(rows);

    const list = await service.list('ada');

    expect(list.notifications).toHaveLength(NOTIFICATION_PAGE_SIZE);
    const last = rows[NOTIFICATION_PAGE_SIZE - 1];
    expect(decodeNotificationCursor(list.nextCursor ?? undefined)).toEqual({
      createdAt: last.createdAt.toISOString(),
      id: last.id,
    });
  });

  it('rejects a cursor it did not write', async () => {
    const { service } = setup();
    await expect(service.list('ada', 'nonsense')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('marks read through a notification and tells the user’s other tabs', async () => {
    const { service, repository, broadcaster } = setup();
    repository.unreadCount.mockResolvedValue(0);

    await service.markRead('ada', 'ABCDEF00-0000-4000-8000-000000000001');

    expect(repository.markReadThrough).toHaveBeenCalledWith(
      'ada',
      'abcdef00-0000-4000-8000-000000000001',
    );
    expect(broadcaster.read).toHaveBeenCalledWith('ada', { unreadCount: 0 });
  });

  it('pushes nothing when marking read changed nothing', async () => {
    const { service, repository, broadcaster } = setup();
    repository.markReadThrough.mockResolvedValue(0);
    await service.markRead('ada', notification(1).id);
    expect(broadcaster.read).not.toHaveBeenCalled();
  });

  it('removes a former member’s notifications for that guild', async () => {
    const { service, repository } = setup();
    const manager = {} as EntityManager;
    await service.removeForMemberWith(manager, 'guild-1', 'ada');
    expect(repository.deleteForMemberWith).toHaveBeenCalledWith(
      manager,
      'guild-1',
      'ada',
    );
  });
});
