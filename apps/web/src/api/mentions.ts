import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import { request } from './auth';

export interface ChannelMentions {
  channelId: string;
  count: number;
  /** The earliest unread message that mentions the current user. */
  oldestMessageId: string;
}

export interface UnreadMentions {
  /** Only channels with unread mentions. */
  channels: ChannelMentions[];
}

/** Pushed to the user's own sockets; `count` is the whole, never a delta. */
export interface MentionCountEvent {
  guildId: string;
  channelId: string;
  count: number;
  oldestMessageId: string | null;
}

export const MENTION_COUNT_EVENT = 'mention.count';

export function unreadMentionsQueryKey(guildId: string) {
  return ['mentions', guildId] as const;
}

export function useUnreadMentions(guildId: string) {
  return useQuery({
    queryKey: unreadMentionsQueryKey(guildId),
    queryFn: () =>
      request<UnreadMentions>(`/api/v1/guilds/${guildId}/mentions/unread`),
    enabled: guildId !== '',
    // The socket keeps counts current and they are reloaded on reconnect.
    staleTime: Infinity,
  });
}

export function mentionsIn(
  unread: UnreadMentions | undefined,
  channelId: string,
): ChannelMentions | null {
  return (
    unread?.channels.find((entry) => entry.channelId === channelId) ?? null
  );
}

/** Sets one channel's count in a guild's unread mentions. */
export function withChannelCount(
  current: UnreadMentions | undefined,
  event: Omit<MentionCountEvent, 'guildId'>,
): UnreadMentions | undefined {
  if (!current) {
    return current;
  }
  const others = current.channels.filter(
    (entry) => entry.channelId !== event.channelId,
  );
  if (event.count <= 0 || !event.oldestMessageId) {
    return others.length === current.channels.length
      ? current
      : { channels: others };
  }
  return {
    channels: [
      ...others,
      {
        channelId: event.channelId,
        count: event.count,
        oldestMessageId: event.oldestMessageId,
      },
    ],
  };
}

export function applyMentionCount(
  queryClient: QueryClient,
  event: MentionCountEvent,
): void {
  queryClient.setQueryData<UnreadMentions>(
    unreadMentionsQueryKey(event.guildId),
    (current) => withChannelCount(current, event),
  );
}

export function markMentionsRead(messageIds: string[]): Promise<void> {
  return request<void>('/api/v1/mentions/read', {
    method: 'POST',
    body: JSON.stringify({ messageIds }),
  });
}

/**
 * Reports messages the user has seen. The count drops right away by the
 * number of seen ids; the server then pushes the real count, oldest unread
 * included, which replaces this guess.
 */
export function useMarkMentionsRead(guildId: string, channelId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    (messageIds: string[]): void => {
      if (messageIds.length === 0) {
        return;
      }
      queryClient.setQueryData<UnreadMentions>(
        unreadMentionsQueryKey(guildId),
        (current) => {
          const entry = mentionsIn(current, channelId);
          if (!entry) {
            return current;
          }
          const count = Math.max(0, entry.count - messageIds.length);
          return withChannelCount(current, {
            channelId,
            count,
            oldestMessageId: messageIds.includes(entry.oldestMessageId)
              ? null
              : entry.oldestMessageId,
          });
        },
      );
      markMentionsRead(messageIds).catch(() => {
        // Unread counts stay right on the server: reload them.
        void queryClient.invalidateQueries({
          queryKey: unreadMentionsQueryKey(guildId),
        });
      });
    },
    [queryClient, guildId, channelId],
  );
}
