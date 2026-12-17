import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { request } from './auth';
import type { MemberTier } from './guilds';

type NotificationBase = {
  id: string;
  createdAt: string;
  read: boolean;
  guildId: string;
  channelId: string | null;
  /** For event_updated: the message that shows the event. */
  messageId: string | null;
  eventId: string | null;
  actorId: string | null;
};

export type GuildJoinedNotification = NotificationBase & {
  type: 'guild_joined';
  data: { guildName: string };
};

export type RoleChangedNotification = NotificationBase & {
  type: 'role_changed';
  data: {
    guildName: string;
    actorName: string;
    fromTier: MemberTier;
    toTier: MemberTier;
  };
};

export type EventUpdatedNotification = NotificationBase & {
  type: 'event_updated';
  data: {
    guildName: string;
    channelName: string;
    eventName: string;
    actorName: string;
  };
};

/** Named to stay clear of the DOM's `Notification`. */
export type AppNotification =
  GuildJoinedNotification | RoleChangedNotification | EventUpdatedNotification;

export type NotificationPage = {
  notifications: AppNotification[];
  unreadCount: number;
  nextCursor: string | null;
};

export type NotificationHistory = InfiniteData<NotificationPage>;

/** Pushed to the user's own sockets; `unreadCount` is the whole count. */
export type NotificationCreatedEvent = {
  notification: AppNotification;
  unreadCount: number;
};

export type NotificationReadEvent = { unreadCount: number };

export const NOTIFICATION_CREATED_EVENT = 'notification.created';
export const NOTIFICATION_READ_EVENT = 'notification.read';

export const notificationsQueryKey = ['notifications'] as const;

const TIER_RANK: Record<MemberTier, number> = {
  member: 0,
  moderator: 1,
  administrator: 2,
};

/** Whether choosing the entry leads anywhere. */
export function isNavigable(notification: AppNotification): boolean {
  return notification.type !== 'role_changed';
}

/** The sentence the list shows for an entry. */
export function notificationText(notification: AppNotification): string {
  switch (notification.type) {
    case 'guild_joined':
      return `You joined ${notification.data.guildName}`;
    case 'role_changed': {
      const { actorName, fromTier, toTier, guildName } = notification.data;
      const verb =
        TIER_RANK[toTier] > TIER_RANK[fromTier] ? 'promoted' : 'demoted';
      return `${actorName} ${verb} you to ${toTier} in ${guildName}`;
    }
    case 'event_updated':
      return `An event you wanted to participate in, ${notification.data.eventName}, has been updated. Do you want to rejoin?`;
  }
}

/** Where it happened: the guild, and the channel when there is one. */
export function notificationPlace(notification: AppNotification): string {
  return notification.type === 'event_updated'
    ? `${notification.data.guildName} · #${notification.data.channelName}`
    : notification.data.guildName;
}

export function listNotifications(cursor?: string): Promise<NotificationPage> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return request<NotificationPage>(`/api/v1/notifications${query}`);
}

export function markNotificationsRead(throughId: string): Promise<void> {
  return request<void>('/api/v1/notifications/read', {
    method: 'POST',
    body: JSON.stringify({ throughId }),
  });
}

export function useNotifications(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: notificationsQueryKey,
    queryFn: ({ pageParam }) => listNotifications(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
    // The socket keeps the list current and it is reloaded on reconnect.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function allNotifications(
  history: NotificationHistory | undefined,
): AppNotification[] {
  return history?.pages.flatMap((page) => page.notifications) ?? [];
}

/** The newest page carries the count the server last sent. */
export function unreadNotificationCount(
  history: NotificationHistory | undefined,
): number {
  return history?.pages[0]?.unreadCount ?? 0;
}

function withFirstPage(
  history: NotificationHistory,
  update: (page: NotificationPage) => NotificationPage,
): NotificationHistory {
  const [first, ...rest] = history.pages;
  if (!first) {
    return history;
  }
  return { ...history, pages: [update(first), ...rest] };
}

/** Puts a pushed notification on top, once, and takes its count. */
export function withCreated(
  history: NotificationHistory | undefined,
  event: NotificationCreatedEvent,
): NotificationHistory | undefined {
  if (!history) {
    return history;
  }
  const known = allNotifications(history).some(
    (entry) => entry.id === event.notification.id,
  );
  return withFirstPage(history, (page) => ({
    ...page,
    unreadCount: event.unreadCount,
    notifications: known
      ? page.notifications
      : [event.notification, ...page.notifications],
  }));
}

/**
 * Marks the given notification and everything older read, as the server
 * does. What is newer stays unread and is what is left to count.
 */
export function withReadThrough(
  history: NotificationHistory | undefined,
  throughId: string,
): NotificationHistory | undefined {
  if (!history) {
    return history;
  }
  let reached = false;
  let newerUnread = 0;
  const pages = history.pages.map((page) => ({
    ...page,
    notifications: page.notifications.map((entry) => {
      if (entry.id === throughId) {
        reached = true;
      }
      if (!reached) {
        newerUnread += entry.read ? 0 : 1;
        return entry;
      }
      return entry.read ? entry : { ...entry, read: true };
    }),
  }));
  if (!reached) {
    return history;
  }
  return withFirstPage({ ...history, pages }, (page) => ({
    ...page,
    unreadCount: newerUnread,
  }));
}

/** Another tab marked notifications read: take the count, and if nothing is left, the flags. */
export function withReadEvent(
  history: NotificationHistory | undefined,
  event: NotificationReadEvent,
): NotificationHistory | undefined {
  if (!history) {
    return history;
  }
  const pages =
    event.unreadCount === 0
      ? history.pages.map((page) => ({
          ...page,
          notifications: page.notifications.map((entry) =>
            entry.read ? entry : { ...entry, read: true },
          ),
        }))
      : history.pages;
  return withFirstPage({ ...history, pages }, (page) => ({
    ...page,
    unreadCount: event.unreadCount,
  }));
}

export function applyNotificationCreated(
  queryClient: QueryClient,
  event: NotificationCreatedEvent,
): void {
  queryClient.setQueryData<NotificationHistory>(
    notificationsQueryKey,
    (current) => withCreated(current, event),
  );
}

export function applyNotificationRead(
  queryClient: QueryClient,
  event: NotificationReadEvent,
): void {
  queryClient.setQueryData<NotificationHistory>(
    notificationsQueryKey,
    (current) => withReadEvent(current, event),
  );
}

/**
 * Marks everything up to `throughId` read right away; on failure the list
 * is reloaded so the badge shows what the server has.
 */
export function useMarkNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markNotificationsRead,
    onMutate: (throughId: string) => {
      queryClient.setQueryData<NotificationHistory>(
        notificationsQueryKey,
        (current) => withReadThrough(current, throughId),
      );
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
    },
  });
}
