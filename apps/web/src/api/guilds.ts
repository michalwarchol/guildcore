import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

export interface CreateGuildInput {
  name: string;
  description?: string;
  icon?: File | null;
}

export const guildsQueryKey = ['guilds'] as const;

export function useGuilds(enabled = true) {
  return useQuery({
    queryKey: guildsQueryKey,
    queryFn: () => request<Guild[]>('/api/v1/guilds'),
    enabled,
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
