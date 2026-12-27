import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { refreshCurrentUser } from '../api/auth';
import { guildsQueryKey } from '../api/guilds';
import {
  applyNotificationCreated,
  applyNotificationRead,
  NOTIFICATION_CREATED_EVENT,
  NOTIFICATION_READ_EVENT,
  notificationsQueryKey,
  type NotificationCreatedEvent,
  type NotificationReadEvent,
} from '../api/notifications';
import { releaseMessagesSocket, retainMessagesSocket } from './messages-socket';

/**
 * Keeps the notification list current. The server pushes to every socket of
 * the user (its `user:{id}` room, joined on connect), so nothing needs
 * subscribing; what was missed while offline is reloaded on reconnect.
 */
export function useNotificationsSocket(enabled: boolean): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const socket = retainMessagesSocket();
    let sawConnect = socket.connected;

    function onCreated(event: NotificationCreatedEvent): void {
      applyNotificationCreated(queryClient, event);
      if (event.notification.type === 'guild_joined') {
        // Joined from another tab or device: the guild list must know it
        // before the notification can open it.
        void queryClient.invalidateQueries({
          queryKey: guildsQueryKey,
          exact: true,
        });
        refreshCurrentUser(queryClient);
      }
    }

    function onRead(event: NotificationReadEvent): void {
      applyNotificationRead(queryClient, event);
    }

    function onConnect(): void {
      if (sawConnect) {
        void queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
      }
      sawConnect = true;
    }

    socket.on(NOTIFICATION_CREATED_EVENT, onCreated);
    socket.on(NOTIFICATION_READ_EVENT, onRead);
    socket.on('connect', onConnect);
    return () => {
      socket.off(NOTIFICATION_CREATED_EVENT, onCreated);
      socket.off(NOTIFICATION_READ_EVENT, onRead);
      socket.off('connect', onConnect);
      releaseMessagesSocket();
    };
  }, [enabled, queryClient]);
}
