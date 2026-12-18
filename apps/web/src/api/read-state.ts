import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { request } from './auth';

/** A place in a channel's history: messages are ordered by time, then id. */
export interface ReadPosition {
  createdAt: string;
  /** Null when the member's join time stands in for a message. */
  id: string | null;
}

export interface ChannelReadState {
  channelId: string;
  /** The newest message that is not deleted; null in an empty channel. */
  lastMessageId: string | null;
  lastMessageAt: string | null;
  /** Where the user has read up to; their join time if not read yet. */
  lastReadAt: string;
  lastReadMessageId: string | null;
}

export interface GuildReadState {
  /** Every text channel of the guild. */
  channels: ChannelReadState[];
}

/** Sent to the guild room once a message is created in one of its channels. */
export interface ChannelActivityEvent {
  guildId: string;
  channelId: string;
  messageId: string;
  createdAt: string;
  authorId: string | null;
}

/** Sent to the user's own sockets when their marker moves forward. */
export interface ChannelReadEvent {
  guildId: string;
  channelId: string;
  lastReadAt: string;
  lastReadMessageId: string;
}

export const CHANNEL_ACTIVITY_EVENT = 'channel.activity';
export const CHANNEL_READ_EVENT = 'channel.read';

/** How long reads are gathered before the newest one is sent. */
export const READ_SEND_DELAY_MS = 1500;

export function readStateQueryKey(guildId: string) {
  return ['read-state', guildId] as const;
}

export function useGuildReadState(guildId: string) {
  return useQuery({
    queryKey: readStateQueryKey(guildId),
    queryFn: () =>
      request<GuildReadState>(`/api/v1/guilds/${guildId}/read-state`),
    enabled: guildId !== '',
    // The guild room keeps it current and it is reloaded on reconnect.
    staleTime: Infinity,
  });
}

/** Whether `message` comes after `marker` in history order. */
export function isAfter(
  message: { createdAt: string; id: string },
  marker: ReadPosition,
): boolean {
  const at = Date.parse(message.createdAt);
  const readAt = Date.parse(marker.createdAt);
  if (at !== readAt || marker.id === null) {
    return at > readAt;
  }
  return message.id > marker.id;
}

export function readPositionOf(entry: ChannelReadState): ReadPosition {
  return { createdAt: entry.lastReadAt, id: entry.lastReadMessageId };
}

export function isChannelUnread(entry: ChannelReadState | null): boolean {
  if (!entry?.lastMessageId || !entry.lastMessageAt) {
    return false;
  }
  return isAfter(
    { createdAt: entry.lastMessageAt, id: entry.lastMessageId },
    readPositionOf(entry),
  );
}

export function channelReadState(
  state: GuildReadState | undefined,
  channelId: string,
): ChannelReadState | null {
  return state?.channels.find((entry) => entry.channelId === channelId) ?? null;
}

function updateChannel(
  current: GuildReadState | undefined,
  channelId: string,
  update: (entry: ChannelReadState) => ChannelReadState,
): GuildReadState | undefined {
  if (!current) {
    return current;
  }
  let changed = false;
  const channels = current.channels.map((entry) => {
    if (entry.channelId !== channelId) {
      return entry;
    }
    const next = update(entry);
    changed ||= next !== entry;
    return next;
  });
  return changed ? { channels } : current;
}

/** Moves a channel's marker forward to a message; never back. */
export function withReadMessage(
  current: GuildReadState | undefined,
  channelId: string,
  message: { createdAt: string; id: string },
): GuildReadState | undefined {
  return updateChannel(current, channelId, (entry) =>
    isAfter(message, readPositionOf(entry))
      ? {
          ...entry,
          lastReadAt: message.createdAt,
          lastReadMessageId: message.id,
        }
      : entry,
  );
}

/**
 * Records a new message as the channel's newest. The reader's own message is
 * read for them, as the server has already moved their marker.
 */
export function withActivity(
  current: GuildReadState | undefined,
  event: ChannelActivityEvent,
  currentUserId: string | undefined,
): GuildReadState | undefined {
  const message = { createdAt: event.createdAt, id: event.messageId };
  const withNewest = updateChannel(current, event.channelId, (entry) => {
    const newest =
      entry.lastMessageAt && entry.lastMessageId
        ? { createdAt: entry.lastMessageAt, id: entry.lastMessageId }
        : null;
    if (newest && !isAfter(message, newest)) {
      return entry;
    }
    return {
      ...entry,
      lastMessageId: event.messageId,
      lastMessageAt: event.createdAt,
    };
  });
  if (currentUserId && event.authorId === currentUserId) {
    return withReadMessage(withNewest, event.channelId, message);
  }
  return withNewest;
}

export function applyChannelActivity(
  queryClient: QueryClient,
  event: ChannelActivityEvent,
  currentUserId: string | undefined,
): void {
  queryClient.setQueryData<GuildReadState>(
    readStateQueryKey(event.guildId),
    (current) => withActivity(current, event, currentUserId),
  );
}

export function applyChannelRead(
  queryClient: QueryClient,
  event: ChannelReadEvent,
): void {
  queryClient.setQueryData<GuildReadState>(
    readStateQueryKey(event.guildId),
    (current) =>
      withReadMessage(current, event.channelId, {
        createdAt: event.lastReadAt,
        id: event.lastReadMessageId,
      }),
  );
}

export function markChannelRead(
  channelId: string,
  messageId: string,
): Promise<void> {
  return request<void>(`/api/v1/channels/${channelId}/read`, {
    method: 'POST',
    body: JSON.stringify({ messageId }),
    // Sent when the tab is hidden or closing too: let it outlive the page.
    keepalive: true,
  });
}

type ReadMessage = { createdAt: string; id: string };

/** Reads waiting to be sent for the channel that is open. */
type ReadBatch = {
  channelId: string;
  pending: ReadMessage | null;
  timer: ReturnType<typeof setTimeout> | null;
  flush: () => void;
};

/**
 * Marks the channel read up to a message the user has seen. The sidebar
 * updates at once; the server hears only the newest message of each
 * READ_SEND_DELAY_MS, and whatever is waiting when the channel closes or the
 * tab is hidden. A read reported after its channel has closed (the list is
 * torn down after the chat) is sent at once.
 */
export function useMarkChannelRead(guildId: string, channelId: string) {
  const queryClient = useQueryClient();
  const batch = useRef<ReadBatch | null>(null);

  const send = useCallback(
    (readChannelId: string, message: ReadMessage): void => {
      markChannelRead(readChannelId, message.id).catch(() => {
        // The server keeps the real marker: reload it.
        void queryClient.invalidateQueries({
          queryKey: readStateQueryKey(guildId),
        });
      });
    },
    [queryClient, guildId],
  );

  useEffect(() => {
    const open: ReadBatch = {
      channelId,
      pending: null,
      timer: null,
      flush: () => {
        if (open.timer !== null) {
          clearTimeout(open.timer);
          open.timer = null;
        }
        const message = open.pending;
        open.pending = null;
        if (message) {
          send(channelId, message);
        }
      },
    };
    batch.current = open;
    function onVisibility(): void {
      if (document.visibilityState === 'hidden') {
        open.flush();
      }
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      open.flush();
      if (batch.current === open) {
        batch.current = null;
      }
    };
  }, [channelId, send]);

  return useCallback(
    (message: ReadMessage): void => {
      const current = channelReadState(
        queryClient.getQueryData<GuildReadState>(readStateQueryKey(guildId)),
        channelId,
      );
      if (current && !isAfter(message, readPositionOf(current))) {
        return;
      }
      queryClient.setQueryData<GuildReadState>(
        readStateQueryKey(guildId),
        (state) => withReadMessage(state, channelId, message),
      );
      const open = batch.current;
      if (!open || open.channelId !== channelId) {
        send(channelId, message);
        return;
      }
      if (!open.pending || isAfter(message, open.pending)) {
        open.pending = message;
      }
      open.timer ??= setTimeout(open.flush, READ_SEND_DELAY_MS);
    },
    [queryClient, guildId, channelId, send],
  );
}
