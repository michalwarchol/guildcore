import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { InfiniteData } from '@tanstack/react-query';
import {
  listMessages,
  messagesQueryKey,
  messageWindowsQueryKey,
  pinsQueryKey,
  type Message,
  type MessagePage,
  type MessageWindowParam,
} from '../api/messages';
import {
  applyPinChange,
  mergeNewestPage,
  replaceMessage,
  upsertIncoming,
  type MessageHistory,
  type PinnedMessages,
} from '../api/message-cache';
import {
  releaseMessagesSocket,
  retainMessagesSocket,
  type SubscribeAck,
} from './messages-socket';

export function useChannelMessages(channelId: string): string | null {
  const queryClient = useQueryClient();
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const sawConnect = useRef(false);

  useEffect(() => {
    const socket = retainMessagesSocket();
    let active = true;
    sawConnect.current = false;
    setSubscribeError(null);
    // History kept from an earlier visit missed everything sent while the
    // channel was closed; without one, useMessages loads it fresh.
    const cachedHistory =
      queryClient.getQueryData(messagesQueryKey(channelId)) !== undefined;

    /**
     * Joins the channel room. With catchUp, reloads what the socket could not
     * deliver once the room is joined, so nothing falls between the two.
     */
    function subscribe(catchUp: boolean): void {
      socket.emit('channel.subscribe', { channelId }, (ack: SubscribeAck) => {
        if (!active) {
          return;
        }
        setSubscribeError(ack.ok ? null : ack.message);
        if (ack.ok && catchUp) {
          void refetchNewest();
          void queryClient.invalidateQueries({
            queryKey: pinsQueryKey(channelId),
          });
        }
      });
    }

    function onCreated(message: Message): void {
      if (message.channelId !== channelId) {
        return;
      }
      queryClient.setQueryData<MessageHistory>(
        messagesQueryKey(channelId),
        (current) => upsertIncoming(current, message),
      );
    }

    function onChanged(message: Message): void {
      if (message.channelId !== channelId) {
        return;
      }
      queryClient.setQueryData<MessageHistory>(
        messagesQueryKey(channelId),
        (current) => replaceMessage(current, message),
      );
      // A window opened around an older message only takes changes; new
      // messages reach it once the reader goes back to the live history.
      queryClient.setQueriesData<InfiniteData<MessagePage, MessageWindowParam>>(
        { queryKey: messageWindowsQueryKey(channelId) },
        (current) => replaceMessage(current, message),
      );
      // Pins travel as message.updated, so the pinned list follows every change.
      queryClient.setQueryData<PinnedMessages>(
        pinsQueryKey(channelId),
        (current) => applyPinChange(current, message),
      );
    }

    function onConnect(): void {
      subscribe(sawConnect.current || cachedHistory);
      sawConnect.current = true;
    }

    async function refetchNewest(): Promise<void> {
      try {
        const fresh = await listMessages(channelId);
        if (!active) {
          return;
        }
        queryClient.setQueryData<MessageHistory>(
          messagesQueryKey(channelId),
          (current) => mergeNewestPage(current, fresh),
        );
      } catch {
        // The history query reports load failures. A missed reconnect refresh
        // leaves the open page in place until the next successful fetch.
      }
    }

    socket.on('connect', onConnect);
    socket.on('message.created', onCreated);
    socket.on('message.updated', onChanged);
    socket.on('message.deleted', onChanged);

    if (socket.connected) {
      subscribe(cachedHistory);
      sawConnect.current = true;
    }

    return () => {
      active = false;
      socket.emit('channel.unsubscribe', { channelId });
      socket.off('connect', onConnect);
      socket.off('message.created', onCreated);
      socket.off('message.updated', onChanged);
      socket.off('message.deleted', onChanged);
      // Windows stop following edits once the room is left; drop them so a
      // later jump loads the slice again instead of showing an old copy.
      queryClient.removeQueries({
        queryKey: messageWindowsQueryKey(channelId),
      });
      releaseMessagesSocket();
    };
  }, [channelId, queryClient]);

  return subscribeError;
}
