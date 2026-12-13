import { useEffect, useMemo, useState } from 'react';
import type { Message } from '../api/messages';
import { releaseMessagesSocket, retainMessagesSocket } from './messages-socket';
import {
  markTyping,
  nextExpiry,
  pruneExpired,
  removeTyper,
  TYPING_EVENT,
  type TypingEntry,
  type TypingEvent,
  type TypingUser,
} from './typing';

/**
 * Who else is typing in a channel, in the order they started. Relies on the
 * room subscription made by `useChannelMessages`; the current user is never
 * listed, including from their other tabs.
 */
export function useChannelTyping(
  channelId: string,
  currentUserId: string | undefined,
): TypingUser[] {
  const [entries, setEntries] = useState<TypingEntry[]>([]);

  useEffect(() => {
    const socket = retainMessagesSocket();
    setEntries([]);

    function onTyping(event: TypingEvent): void {
      if (event.channelId !== channelId) {
        return;
      }
      if (event.typing) {
        const { id, displayName, avatarUrl } = event.user;
        setEntries((current) =>
          markTyping(current, { id, displayName, avatarUrl }, Date.now()),
        );
        return;
      }
      setEntries((current) => removeTyper(current, event.userId));
    }

    function onMessage(message: Message): void {
      const author = message.author;
      if (message.channelId === channelId && author) {
        setEntries((current) => removeTyper(current, author.id));
      }
    }

    // Typing state is not replayed after a reconnect; start clean and let
    // heartbeats rebuild it.
    function onConnect(): void {
      setEntries([]);
    }

    socket.on(TYPING_EVENT, onTyping);
    socket.on('message.created', onMessage);
    socket.on('connect', onConnect);
    return () => {
      socket.off(TYPING_EVENT, onTyping);
      socket.off('message.created', onMessage);
      socket.off('connect', onConnect);
      releaseMessagesSocket();
    };
  }, [channelId]);

  useEffect(() => {
    const expiry = nextExpiry(entries);
    if (expiry === null) {
      return;
    }
    const timer = setTimeout(
      () => setEntries((current) => pruneExpired(current, Date.now())),
      Math.max(0, expiry - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [entries]);

  return useMemo(
    () =>
      entries
        .filter((entry) => entry.user.id !== currentUserId)
        .map((entry) => entry.user),
    [entries, currentUserId],
  );
}
