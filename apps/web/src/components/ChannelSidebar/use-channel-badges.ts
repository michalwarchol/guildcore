import { useMemo } from 'react';
import { useUnreadMentions } from '../../api/mentions';
import { useGuildReadState } from '../../api/read-state';
import { mentionCountsOf, unreadChannelIdsOf } from './ChannelSidebar.utils';

export type ChannelBadges = {
  mentionCount: (channelId: string) => number | undefined;
  isUnread: (channelId: string) => boolean;
};

/** Unread mention counts and unread markers for the guild's channels. */
export function useChannelBadges(
  guildId: string,
  selectedChannelId: string | null,
): ChannelBadges {
  const unreadMentions = useUnreadMentions(guildId);
  const readState = useGuildReadState(guildId);
  const mentionCounts = useMemo(
    () => mentionCountsOf(unreadMentions.data),
    [unreadMentions.data],
  );
  const unreadChannels = useMemo(
    () => unreadChannelIdsOf(readState.data),
    [readState.data],
  );

  return {
    mentionCount: (channelId) => mentionCounts.get(channelId),
    // The open channel is being read: it never shows as unread.
    isUnread: (channelId) =>
      channelId !== selectedChannelId && unreadChannels.has(channelId),
  };
}
