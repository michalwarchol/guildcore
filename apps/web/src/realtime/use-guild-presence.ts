import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  applyPresence,
  guildMembersQueryKey,
  PRESENCE_CHANGED_EVENT,
  type PresenceChangedEvent,
} from '../api/guilds';
import { releaseGuildRoom, retainGuildRoom } from './guild-room';
import {
  releaseMessagesSocket,
  retainMessagesSocket,
  type SubscribeAck,
} from './messages-socket';

/**
 * Keeps the open guild's online and offline members current. The socket joins
 * the guild's room, shared with events and unread state (see guild-room.ts).
 * Changes missed while disconnected are only visible over HTTP, so the list
 * is reloaded once the room is joined again after a reconnect.
 */
export function useGuildPresence(guildId: string): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (guildId === '') {
      return;
    }
    const socket = retainMessagesSocket();
    retainGuildRoom(guildId);
    let active = true;
    let sawConnect = false;

    function reload(): void {
      void queryClient.invalidateQueries({
        queryKey: guildMembersQueryKey(guildId),
      });
    }

    function subscribe(catchUp: boolean): void {
      socket.emit('guild.subscribe', { guildId }, (ack: SubscribeAck) => {
        if (active && ack.ok && catchUp) {
          reload();
        }
      });
    }

    function onPresence(event: PresenceChangedEvent): void {
      if (event.guildId !== guildId) {
        return;
      }
      // Someone the cached list does not know yet, e.g. a new member.
      if (!applyPresence(queryClient, guildId, event)) {
        reload();
      }
    }

    function onConnect(): void {
      subscribe(sawConnect);
      sawConnect = true;
    }

    socket.on(PRESENCE_CHANGED_EVENT, onPresence);
    socket.on('connect', onConnect);
    if (socket.connected) {
      subscribe(false);
      sawConnect = true;
    }
    return () => {
      active = false;
      releaseGuildRoom(socket, guildId);
      socket.off(PRESENCE_CHANGED_EVENT, onPresence);
      socket.off('connect', onConnect);
      releaseMessagesSocket();
    };
  }, [guildId, queryClient]);
}
