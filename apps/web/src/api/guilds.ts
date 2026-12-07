import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { routes } from '../routes';
import { request } from './auth';

export interface Guild {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface GuildDetail extends Guild {
  membership: {
    joinedAt: string;
    nickname: string | null;
  };
}

export interface CreateGuildInput {
  name: string;
  description?: string;
  icon?: File | null;
}

export interface UpdateGuildInput {
  name: string;
  description: string;
  icon?: File | null;
  clearIcon?: boolean;
}

export const guildsQueryKey = ['guilds'] as const;

export function guildQueryKey(guildId: string) {
  return ['guilds', guildId] as const;
}

export function useGuilds(enabled = true) {
  return useQuery({
    queryKey: guildsQueryKey,
    queryFn: () => request<Guild[]>('/api/v1/guilds'),
    enabled,
  });
}

export function useGuild(guildId: string) {
  return useQuery({
    queryKey: guildQueryKey(guildId),
    queryFn: () => request<GuildDetail>(`/api/v1/guilds/${guildId}`),
    enabled: Boolean(guildId),
  });
}

export function useCreateGuild() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateGuildInput) => {
      const body = new FormData();
      body.set('name', input.name);
      if (input.description) {
        body.set('description', input.description);
      }
      if (input.icon) {
        body.set('icon', input.icon);
      }
      return request<Guild>('/api/v1/guilds', {
        method: 'POST',
        body,
      });
    },
    onSuccess: (guild) => {
      queryClient.setQueryData<Guild[]>(guildsQueryKey, (current) =>
        current ? [...current, guild] : [guild],
      );
    },
  });
}

export function useUpdateGuild(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateGuildInput) => {
      const body = new FormData();
      body.set('name', input.name);
      body.set('description', input.description);
      if (input.icon) {
        body.set('icon', input.icon);
      }
      if (input.clearIcon) {
        body.set('clearIcon', 'true');
      }
      return request<Guild>(`/api/v1/guilds/${guildId}`, {
        method: 'PATCH',
        body,
      });
    },
    onSuccess: (guild) => {
      queryClient.setQueryData<Guild[]>(guildsQueryKey, (current) =>
        current?.map((item) => (item.id === guild.id ? guild : item)),
      );
      queryClient.setQueryData<GuildDetail>(
        guildQueryKey(guild.id),
        (current) => (current ? { ...current, ...guild } : current),
      );
    },
  });
}

export function useDeleteGuild() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (guildId: string) =>
      request<void>(`/api/v1/guilds/${guildId}`, { method: 'DELETE' }),
    onSuccess: (_result, guildId) => {
      queryClient.setQueryData<Guild[]>(guildsQueryKey, (current) =>
        current?.filter((guild) => guild.id !== guildId),
      );
      queryClient.removeQueries({ queryKey: guildQueryKey(guildId) });
      void navigate(routes.app);
    },
  });
}
