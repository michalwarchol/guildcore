import { useEffect, useMemo, useState } from 'react';
import {
  mentionsIn,
  useMarkMentionsRead,
  useUnreadMentions,
  type ChannelMentions,
} from '../../api/mentions';
import type { Message } from '../../api/messages';
import {
  channelReadState,
  isAfter,
  isChannelUnread,
  readPositionOf,
  useGuildReadState,
  useMarkChannelRead,
  type ReadPosition,
} from '../../api/read-state';
import { messageMentions } from '../MessageRow/mention-text';
import { firstUnreadId } from './ChannelChat.utils';

/** Where the reader had read up to when they opened the channel. */
export type OpenedSnapshot = {
  /** Null when nothing was unread: no divider. */
  since: ReadPosition | null;
};

type Channel = { id: string; guildId: string };

/**
 * Keeps where the reader was when the channel opened, for the divider: reading
 * on moves the marker, not the divider. Null until the read state has loaded.
 */
export function useOpenedSnapshot(channel: Channel): OpenedSnapshot | null {
  const readState = useGuildReadState(channel.guildId);
  const channelRead = channelReadState(readState.data, channel.id);
  const [opened, setOpened] = useState<OpenedSnapshot | null>(null);
  useEffect(() => {
    if (opened || !channelRead) {
      return;
    }
    setOpened({
      since: isChannelUnread(channelRead) ? readPositionOf(channelRead) : null,
    });
  }, [channelRead, opened]);
  return opened;
}

export type ReadTracking = {
  /** This channel's unread mentions of the reader, if any. */
  mentions: ChannelMentions | null;
  /** Messages mentioning the reader; seeing one marks the mention read. */
  trackSeenIds: Set<string>;
  onMessagesSeen: (messageIds: string[]) => void;
  /** Others' messages past the read marker; seeing one reads up to it. */
  trackReadIds: Set<string>;
  onMessagesRead: (messageIds: string[]) => void;
  unreadDividerId: string | null;
};

type Options = {
  channel: Channel;
  messages: Message[];
  hasOlder: boolean;
  opened: OpenedSnapshot | null;
  currentUserId: string | undefined;
};

/** Which shown messages move the read marker and clear mentions. */
export function useReadTracking({
  channel,
  messages,
  hasOlder,
  opened,
  currentUserId,
}: Options): ReadTracking {
  const unreadMentions = useUnreadMentions(channel.guildId);
  const mentions = mentionsIn(unreadMentions.data, channel.id);
  const markSeen = useMarkMentionsRead(channel.guildId, channel.id);
  const readState = useGuildReadState(channel.guildId);
  const channelRead = channelReadState(readState.data, channel.id);
  const markRead = useMarkChannelRead(channel.guildId, channel.id);

  const hasUnreadMentions = (mentions?.count ?? 0) > 0;
  // Only messages that mention the reader are watched, and only while some
  // mention in this channel is unread: reading the rest changes nothing.
  const mentionIdsKey =
    hasUnreadMentions && currentUserId
      ? messages
          .filter((message) => messageMentions(message, currentUserId))
          .map((message) => message.id)
          .join(',')
      : '';
  const trackSeenIds = useIdSet(mentionIdsKey);

  const readMarker = channelRead ? readPositionOf(channelRead) : null;
  const readIdsKey =
    readMarker && currentUserId
      ? messages
          .filter(
            (message) =>
              message.author?.id !== currentUserId &&
              isAfter(message, readMarker),
          )
          .map((message) => message.id)
          .join(',')
      : '';
  const trackReadIds = useIdSet(readIdsKey);

  function onMessagesRead(messageIds: string[]): void {
    const seen = new Set(messageIds);
    const newest = messages.findLast((message) => seen.has(message.id));
    if (newest) {
      markRead(newest);
    }
  }

  return {
    mentions,
    trackSeenIds,
    onMessagesSeen: markSeen,
    trackReadIds,
    onMessagesRead,
    unreadDividerId: firstUnreadId(
      messages,
      opened?.since ?? null,
      currentUserId,
      hasOlder,
    ),
  };
}

/** A set that keeps its identity while the comma-joined ids stay the same. */
function useIdSet(key: string): Set<string> {
  return useMemo(() => new Set(key ? key.split(',') : []), [key]);
}
