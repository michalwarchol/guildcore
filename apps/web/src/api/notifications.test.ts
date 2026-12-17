import { describe, expect, it } from 'vitest';
import {
  allNotifications,
  isNavigable,
  notificationPlace,
  notificationText,
  unreadNotificationCount,
  withCreated,
  withReadEvent,
  withReadThrough,
  type AppNotification,
  type NotificationHistory,
} from './notifications';

function joined(id: string, read = false): AppNotification {
  return {
    id,
    type: 'guild_joined',
    createdAt: '2026-12-16T10:00:00.000Z',
    read,
    guildId: 'guild-1',
    channelId: null,
    messageId: null,
    eventId: null,
    actorId: null,
    data: { guildName: 'Ashen Keep' },
  };
}

const roleChange: AppNotification = {
  ...joined('role'),
  type: 'role_changed',
  actorId: 'mina',
  data: {
    guildName: 'Ashen Keep',
    actorName: 'Mina Cole',
    fromTier: 'member',
    toTier: 'moderator',
  },
};

const eventUpdate: AppNotification = {
  ...joined('event'),
  type: 'event_updated',
  channelId: 'raids',
  messageId: 'message-1',
  eventId: 'event-1',
  actorId: 'mina',
  data: {
    guildName: 'Ashen Keep',
    channelName: 'raids',
    eventName: 'Raid night',
    actorName: 'Mina Cole',
  },
};

function history(
  pages: AppNotification[][],
  unreadCount: number,
): NotificationHistory {
  return {
    pages: pages.map((notifications, index) => ({
      notifications,
      unreadCount: index === 0 ? unreadCount : 0,
      nextCursor: null,
    })),
    pageParams: pages.map((_, index) =>
      index === 0 ? undefined : `c${index}`,
    ),
  };
}

describe('notificationText', () => {
  it('words each type', () => {
    expect(notificationText(joined('a'))).toBe('You joined Ashen Keep');
    expect(notificationText(roleChange)).toBe(
      'Mina Cole promoted you to moderator in Ashen Keep',
    );
    expect(
      notificationText({
        ...roleChange,
        data: {
          ...roleChange.data,
          fromTier: 'administrator',
          toTier: 'member',
        },
      } as AppNotification),
    ).toBe('Mina Cole demoted you to member in Ashen Keep');
    expect(notificationText(eventUpdate)).toBe(
      'An event you wanted to participate in, Raid night, has been updated. Do you want to rejoin?',
    );
  });

  it('names the place and says which entries lead somewhere', () => {
    expect(notificationPlace(eventUpdate)).toBe('Ashen Keep · #raids');
    expect(notificationPlace(joined('a'))).toBe('Ashen Keep');
    expect(isNavigable(joined('a'))).toBe(true);
    expect(isNavigable(eventUpdate)).toBe(true);
    expect(isNavigable(roleChange)).toBe(false);
  });
});

describe('withCreated', () => {
  it('puts a new notification on top and takes the pushed count', () => {
    const next = withCreated(history([[joined('a')]], 1), {
      notification: joined('b'),
      unreadCount: 2,
    });
    expect(allNotifications(next).map((entry) => entry.id)).toEqual(['b', 'a']);
    expect(unreadNotificationCount(next)).toBe(2);
  });

  it('does not add one it already has', () => {
    const next = withCreated(history([[joined('a')], [joined('b')]], 1), {
      notification: joined('b'),
      unreadCount: 1,
    });
    expect(allNotifications(next)).toHaveLength(2);
  });

  it('leaves an unloaded list unloaded', () => {
    expect(
      withCreated(undefined, { notification: joined('a'), unreadCount: 1 }),
    ).toBeUndefined();
  });
});

describe('withReadThrough', () => {
  it('marks the notification and everything older read, across pages', () => {
    const next = withReadThrough(
      history([[joined('c'), joined('b')], [joined('a')]], 3),
      'b',
    );
    expect(allNotifications(next).map((entry) => entry.read)).toEqual([
      false,
      true,
      true,
    ]);
    expect(unreadNotificationCount(next)).toBe(1);
  });

  it('changes nothing for an id it does not know', () => {
    const before = history([[joined('a')]], 1);
    expect(withReadThrough(before, 'missing')).toBe(before);
  });
});

describe('withReadEvent', () => {
  it('clears every flag once nothing is unread', () => {
    const next = withReadEvent(history([[joined('b'), joined('a')]], 2), {
      unreadCount: 0,
    });
    expect(allNotifications(next).every((entry) => entry.read)).toBe(true);
    expect(unreadNotificationCount(next)).toBe(0);
  });

  it('only takes the count while some remain unread', () => {
    const next = withReadEvent(history([[joined('b'), joined('a')]], 2), {
      unreadCount: 1,
    });
    expect(allNotifications(next).map((entry) => entry.read)).toEqual([
      false,
      false,
    ]);
    expect(unreadNotificationCount(next)).toBe(1);
  });
});
