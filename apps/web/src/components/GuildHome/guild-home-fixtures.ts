import type { QueryClient } from '@tanstack/react-query';
import { currentUserQueryKey } from '../../api/auth';
import {
  channelTreeQueryKey,
  type Channel,
  type ChannelTree,
} from '../../api/channels';
import { guildEventsQueryKey } from '../../api/event-cache';
import type { GuildEvent } from '../../api/events';
import { guildMembersQueryKey } from '../../api/guilds';
import {
  unreadMentionsQueryKey,
  type UnreadMentions,
} from '../../api/mentions';
import { readStateQueryKey, type ChannelReadState } from '../../api/read-state';
import {
  guildSteamActivityQueryKey,
  type GuildSteamActivity,
} from '../../api/steam';
import {
  channelTree,
  guildId,
  memberList,
} from '../EventSection/event-fixtures';

export const guild = { id: guildId, name: 'Ashen Keep', iconUrl: null };
export const user = { id: 'ada', displayName: 'Ada Member' };

export function textChannel(id: string, name: string): Channel {
  return { ...channelTree.channels[0], id, name };
}

/** Read up to midnight; unread when something was posted after that. */
export function readEntry(
  channelId: string,
  lastMessageAt: string | null,
): ChannelReadState {
  return {
    channelId,
    lastMessageId: lastMessageAt ? `last-${channelId}` : null,
    lastMessageAt,
    lastReadAt: '2026-12-01T00:00:00.000Z',
    lastReadMessageId: null,
  };
}

export function mention(
  channelId: string,
  count: number,
): UnreadMentions['channels'][number] {
  return { channelId, count, oldestMessageId: `mention-${channelId}` };
}

export function playing(
  userId: string,
  name: string | null,
): GuildSteamActivity['members'][number] {
  return {
    userId,
    personaName: null,
    profileUrl: null,
    playing: name ? { gameId: name, name } : null,
  };
}

export type HallData = {
  tree?: ChannelTree;
  events?: GuildEvent[];
  mentions?: UnreadMentions['channels'];
  readState?: ChannelReadState[];
  steam?: GuildSteamActivity['members'];
};

/** Fills the caches the guild home reads. */
export function seedHall(
  queryClient: QueryClient,
  {
    tree = channelTree,
    events = [],
    mentions = [],
    readState = [],
    steam = [],
  }: HallData,
): void {
  queryClient.setQueryData(currentUserQueryKey, {
    ...user,
    username: 'ada',
    email: 'ada@example.com',
    avatarUrl: null,
    primaryGuildId: null,
  });
  queryClient.setQueryData(channelTreeQueryKey(guildId), tree);
  queryClient.setQueryData(guildMembersQueryKey(guildId), memberList(false));
  queryClient.setQueryData(guildEventsQueryKey(guildId), events);
  queryClient.setQueryData(unreadMentionsQueryKey(guildId), {
    channels: mentions,
  });
  queryClient.setQueryData(readStateQueryKey(guildId), { channels: readState });
  queryClient.setQueryData(guildSteamActivityQueryKey(guildId), {
    members: steam,
  });
}
