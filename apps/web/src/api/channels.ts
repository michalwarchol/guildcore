import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './auth';

export type ChannelType = 'text' | 'voice';

export interface Channel {
  id: string;
  guildId: string;
  sectionId: string | null;
  name: string;
  type: ChannelType;
  emoji: string;
  gameTag: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChannelSection {
  id: string;
  guildId: string;
  name: string;
  position: number;
  channels: Channel[];
}

export interface ChannelTree {
  sections: ChannelSection[];
  channels: Channel[];
  canManage: boolean;
}

export function channelTreeQueryKey(guildId: string): readonly string[] {
  return ['guilds', guildId, 'channels'];
}

export function findChannel(
  tree: ChannelTree | undefined,
  channelId: string | null,
): Channel | null {
  if (!tree || !channelId) {
    return null;
  }
  for (const section of tree.sections) {
    const match = section.channels.find((channel) => channel.id === channelId);
    if (match) {
      return match;
    }
  }
  return tree.channels.find((channel) => channel.id === channelId) ?? null;
}

export function useChannelTree(guildId: string) {
  return useQuery({
    queryKey: channelTreeQueryKey(guildId),
    queryFn: () => request<ChannelTree>(`/api/v1/guilds/${guildId}/channels`),
    enabled: guildId !== '',
  });
}

export function useMoveChannel(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { channelId: string; sectionId: string | null }) =>
      request<Channel>(`/api/v1/channels/${input.channelId}`, {
        method: 'PATCH',
        body: JSON.stringify({ sectionId: input.sectionId }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: channelTreeQueryKey(guildId),
      });
    },
  });
}

function renameInTree(
  tree: ChannelTree,
  channelId: string,
  name: string,
): ChannelTree {
  const rename = (channel: Channel): Channel =>
    channel.id === channelId ? { ...channel, name } : channel;
  return {
    ...tree,
    sections: tree.sections.map((section) => ({
      ...section,
      channels: section.channels.map(rename),
    })),
    channels: tree.channels.map(rename),
  };
}

export function useRenameChannel(guildId: string) {
  const queryClient = useQueryClient();
  const queryKey = channelTreeQueryKey(guildId);
  return useMutation({
    mutationFn: (input: { channelId: string; name: string }) =>
      request<Channel>(`/api/v1/channels/${input.channelId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: input.name }),
      }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<ChannelTree>(queryKey);
      if (previous) {
        queryClient.setQueryData<ChannelTree>(
          queryKey,
          renameInTree(previous, input.channelId, input.name),
        );
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useDeleteChannel(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) =>
      request<void>(`/api/v1/channels/${channelId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: channelTreeQueryKey(guildId),
      });
    },
  });
}

export function useDeleteSection(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sectionId: string) =>
      request<void>(`/api/v1/sections/${sectionId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: channelTreeQueryKey(guildId),
      });
    },
  });
}

export interface NewChannelInput {
  name: string;
  type: ChannelType;
  emoji: string;
  gameTag?: string;
}

export function useCreateChannel(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewChannelInput) =>
      request<Channel>(`/api/v1/guilds/${guildId}/channels`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: channelTreeQueryKey(guildId),
      });
    },
  });
}

export function useCreateSection(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      request<ChannelSection>(`/api/v1/guilds/${guildId}/sections`, {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: channelTreeQueryKey(guildId),
      });
    },
  });
}

export function useReorderSections(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sectionIds: string[]) =>
      request<void>(`/api/v1/guilds/${guildId}/sections/order`, {
        method: 'PATCH',
        body: JSON.stringify({ sectionIds }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: channelTreeQueryKey(guildId),
      });
    },
  });
}
