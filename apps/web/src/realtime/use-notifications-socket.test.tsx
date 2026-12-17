import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { guildsQueryKey } from '../api/guilds';
import {
  allNotifications,
  notificationsQueryKey,
  unreadNotificationCount,
  type AppNotification,
  type NotificationHistory,
} from '../api/notifications';
import { useNotificationsSocket } from './use-notifications-socket';

type Handler = (payload: never) => void;

const handlers = new Map<string, Set<Handler>>();

const socket = vi.hoisted(() => ({
  connected: true,
  on: vi.fn(),
  off: vi.fn(),
}));

const release = vi.hoisted(() => vi.fn());

vi.mock('./messages-socket', () => ({
  retainMessagesSocket: () => socket,
  releaseMessagesSocket: release,
}));

function fire(event: string, payload?: unknown): void {
  act(() => {
    for (const handler of handlers.get(event) ?? []) {
      (handler as (value: unknown) => void)(payload);
    }
  });
}

function joined(id: string): AppNotification {
  return {
    id,
    type: 'guild_joined',
    createdAt: '2026-12-16T10:00:00.000Z',
    read: false,
    guildId: 'guild-1',
    channelId: null,
    messageId: null,
    eventId: null,
    actorId: null,
    data: { guildName: 'Ashen Keep' },
  };
}

function setup(enabled = true) {
  const client = new QueryClient();
  client.setQueryData<NotificationHistory>(notificationsQueryKey, {
    pages: [{ notifications: [joined('a')], unreadCount: 1, nextCursor: null }],
    pageParams: [undefined],
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useNotificationsSocket(enabled), { wrapper });
  const list = () =>
    client.getQueryData<NotificationHistory>(notificationsQueryKey);
  return { client, hook, list };
}

describe('useNotificationsSocket', () => {
  beforeEach(() => {
    handlers.clear();
    release.mockClear();
    socket.on.mockImplementation((event: string, handler: Handler) => {
      const set = handlers.get(event) ?? new Set<Handler>();
      set.add(handler);
      handlers.set(event, set);
    });
    socket.off.mockImplementation((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    });
  });

  it('adds pushed notifications and reloads the guilds a join adds', () => {
    const { client, list } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');

    fire('notification.created', {
      notification: joined('b'),
      unreadCount: 2,
    });

    expect(allNotifications(list()).map((entry) => entry.id)).toEqual([
      'b',
      'a',
    ]);
    expect(unreadNotificationCount(list())).toBe(2);
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: guildsQueryKey,
      exact: true,
    });
  });

  it('follows reads made in another tab', () => {
    const { list } = setup();
    fire('notification.read', { unreadCount: 0 });
    expect(unreadNotificationCount(list())).toBe(0);
    expect(allNotifications(list())[0].read).toBe(true);
  });

  it('reloads the list when the socket reconnects', () => {
    const { client } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    fire('connect');
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: notificationsQueryKey,
    });
  });

  it('lets go of the socket on unmount and does nothing when disabled', () => {
    const { hook } = setup();
    hook.unmount();
    expect(release).toHaveBeenCalledTimes(1);
    expect(handlers.get('notification.created')?.size ?? 0).toBe(0);

    socket.on.mockClear();
    setup(false);
    expect(socket.on).not.toHaveBeenCalled();
  });
});
