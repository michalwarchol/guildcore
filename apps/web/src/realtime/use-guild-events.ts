import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  applyEvent,
  forgetEvent,
  guildEventsQueryKey,
} from '../api/event-cache';
import type { GuildEvent } from '../api/events';
import { releaseGuildRoom, retainGuildRoom } from './guild-room';
import {
  releaseMessagesSocket,
  retainMessagesSocket,
  type SubscribeAck,
} from './messages-socket';

type EventDeleted = { id: string; guildId: string; channelId: string };

/**
 * Joins the guild room so event cards and the sidebar follow creates, joins,
 * leaves and removals. Returns the subscribe error, if any.
 */
export function useGuildEventsSocket(guildId: string): string | null {
  const queryClient = useQueryClient();
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const sawConnect = useRef(false);

  useEffect(() => {
    const socket = retainMessagesSocket();
    retainGuildRoom(guildId);
    let active = true;
    sawConnect.current = false;
    setSubscribeError(null);

    function subscribe(): void {
      socket.emit('guild.subscribe', { guildId }, (ack: SubscribeAck) => {
        if (active) {
          setSubscribeError(ack.ok ? null : ack.message);
        }
      });
    }

    function onChanged(event: GuildEvent): void {
      if (event.guildId === guildId) {
        applyEvent(queryClient, event);
      }
    }

    function onDeleted(event: EventDeleted): void {
      if (event.guildId === guildId) {
        forgetEvent(queryClient, event);
      }
    }

    function onConnect(): void {
      subscribe();
      if (sawConnect.current) {
        // Events changed while offline are only in PostgreSQL: reload them.
        void queryClient.invalidateQueries({
          queryKey: guildEventsQueryKey(guildId),
        });
        void queryClient.invalidateQueries({ queryKey: ['events'] });
      }
      sawConnect.current = true;
    }

    socket.on('connect', onConnect);
    socket.on('event.created', onChanged);
    socket.on('event.updated', onChanged);
    socket.on('event.deleted', onDeleted);
    if (socket.connected) {
      subscribe();
      sawConnect.current = true;
    }

    return () => {
      active = false;
      releaseGuildRoom(socket, guildId);
      socket.off('connect', onConnect);
      socket.off('event.created', onChanged);
      socket.off('event.updated', onChanged);
      socket.off('event.deleted', onDeleted);
      releaseMessagesSocket();
    };
  }, [guildId, queryClient]);

  return subscribeError;
}
