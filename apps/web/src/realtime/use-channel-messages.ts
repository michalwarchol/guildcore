import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { listMessages, messagesQueryKey, type Message } from '../api/messages';
import {
  mergeNewestPage,
  replaceMessage,
  upsertIncoming,
  type MessageHistory,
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
    setSubscribeError(null);

    function subscribe(): void {
      socket.emit('channel.subscribe', { channelId }, (ack: SubscribeAck) => {
        if (!active) {
          return;
        }
        setSubscribeError(ack.ok ? null : ack.message);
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
    }

    function onConnect(): void {
      subscribe();
      if (sawConnect.current) {
        void refetchNewest();
      }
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
      subscribe();
    }

    return () => {
      active = false;
      socket.emit('channel.unsubscribe', { channelId });
      socket.off('connect', onConnect);
      socket.off('message.created', onCreated);
      socket.off('message.updated', onChanged);
      socket.off('message.deleted', onChanged);
      releaseMessagesSocket();
    };
  }, [channelId, queryClient]);

  return subscribeError;
}
