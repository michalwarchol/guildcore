import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  applyMentionCount,
  MENTION_COUNT_EVENT,
  type MentionCountEvent,
} from '../api/mentions';
import { releaseMessagesSocket, retainMessagesSocket } from './messages-socket';

/**
 * Keeps unread mention counts current. The server pushes counts to every
 * socket of the user (its `user:{id}` room, joined on connect), so nothing
 * needs subscribing; counts missed while offline are reloaded on reconnect.
 */
export function useMentionsSocket(enabled: boolean): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const socket = retainMessagesSocket();
    let sawConnect = socket.connected;

    function onCount(event: MentionCountEvent): void {
      applyMentionCount(queryClient, event);
    }

    function onConnect(): void {
      if (sawConnect) {
        void queryClient.invalidateQueries({ queryKey: ['mentions'] });
      }
      sawConnect = true;
    }

    socket.on(MENTION_COUNT_EVENT, onCount);
    socket.on('connect', onConnect);
    return () => {
      socket.off(MENTION_COUNT_EVENT, onCount);
      socket.off('connect', onConnect);
      releaseMessagesSocket();
    };
  }, [enabled, queryClient]);
}
