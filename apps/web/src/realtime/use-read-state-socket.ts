import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import {
  applyChannelActivity,
  applyChannelRead,
  CHANNEL_ACTIVITY_EVENT,
  CHANNEL_READ_EVENT,
  readStateQueryKey,
  type ChannelActivityEvent,
  type ChannelReadEvent,
} from '../api/read-state';
import { releaseGuildRoom, retainGuildRoom } from './guild-room';
import {
  releaseMessagesSocket,
  retainMessagesSocket,
  type SubscribeAck,
} from './messages-socket';

/**
 * Keeps the open guild's unread channels current. The socket joins the
 * guild's room for `channel.activity`, shared with the guild's events (see
 * guild-room.ts); marker moves from the user's other
 * tabs arrive on their own room. State kept from an earlier visit, or from
 * before a reconnect, missed events while the room was left: it is reloaded
 * once the room is joined, so nothing falls between the two.
 */
export function useReadStateSocket(
  guildId: string,
  currentUserId: string | undefined,
): void {
  const queryClient = useQueryClient();
  const userIdRef = useRef(currentUserId);
  userIdRef.current = currentUserId;

  useEffect(() => {
    if (guildId === '') {
      return;
    }
    const socket = retainMessagesSocket();
    retainGuildRoom(guildId);
    let active = true;
    let sawConnect = false;
    const cached =
      queryClient.getQueryData(readStateQueryKey(guildId)) !== undefined;

    function subscribe(catchUp: boolean): void {
      socket.emit('guild.subscribe', { guildId }, (ack: SubscribeAck) => {
        if (active && ack.ok && catchUp) {
          void queryClient.invalidateQueries({
            queryKey: readStateQueryKey(guildId),
          });
        }
      });
    }

    function onActivity(event: ChannelActivityEvent): void {
      if (event.guildId !== guildId) {
        return;
      }
      applyChannelActivity(queryClient, event, userIdRef.current);
    }

    function onRead(event: ChannelReadEvent): void {
      applyChannelRead(queryClient, event);
    }

    function onConnect(): void {
      subscribe(sawConnect || cached);
      sawConnect = true;
    }

    socket.on(CHANNEL_ACTIVITY_EVENT, onActivity);
    socket.on(CHANNEL_READ_EVENT, onRead);
    socket.on('connect', onConnect);
    if (socket.connected) {
      subscribe(cached);
      sawConnect = true;
    }
    return () => {
      active = false;
      releaseGuildRoom(socket, guildId);
      socket.off(CHANNEL_ACTIVITY_EVENT, onActivity);
      socket.off(CHANNEL_READ_EVENT, onRead);
      socket.off('connect', onConnect);
      releaseMessagesSocket();
    };
  }, [guildId, queryClient]);
}
