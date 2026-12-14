import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { routes } from '../routes';
import { currentUserQueryKey, request, type UserProfile } from './auth';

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

/** Worked out by the API: ADMINISTRATOR, then MANAGE_GUILD, otherwise member. */
export type MemberTier = 'administrator' | 'moderator' | 'member';

export const MEMBER_TIER_LABELS: Record<MemberTier, string> = {
  administrator: 'Administrator',
  moderator: 'Moderator',
  member: 'Member',
};

export interface GuildMember {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  joinedAt: string;
  tier: MemberTier;
}

export interface GuildMemberList {
  ownerId: string;
  canManageMembers: boolean;
  /** The caller's own tier. */
  viewerTier: MemberTier;
  members: GuildMember[];
}

const TIER_RANK: Record<MemberTier, number> = {
  member: 0,
  moderator: 1,
  administrator: 2,
};

/**
 * Mirrors the API rule: moderators and administrators may move members at or
 * below their own tier to a tier at or below their own.
 */
export function canAssignTier(
  viewer: MemberTier,
  current: MemberTier,
  next: MemberTier,
): boolean {
  const rank = TIER_RANK[viewer];
  return (
    rank >= TIER_RANK.moderator &&
    TIER_RANK[current] <= rank &&
    TIER_RANK[next] <= rank
  );
}

export function guildMembersQueryKey(guildId: string) {
  return ['guilds', guildId, 'members'] as const;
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

export function useGuildMembers(guildId: string) {
  return useQuery({
    queryKey: guildMembersQueryKey(guildId),
    queryFn: () =>
      request<GuildMemberList>(`/api/v1/guilds/${guildId}/members`),
    enabled: Boolean(guildId),
  });
}

export function useRemoveGuildMember(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      request<void>(`/api/v1/guilds/${guildId}/members/${userId}`, {
        method: 'DELETE',
      }),
    onSuccess: (_result, userId) => {
      const current =
        queryClient.getQueryData<UserProfile>(currentUserQueryKey);
      if (current?.id === userId) {
        queryClient.setQueryData<Guild[]>(guildsQueryKey, (guilds) =>
          guilds?.filter((guild) => guild.id !== guildId),
        );
        void queryClient.invalidateQueries({ queryKey: guildsQueryKey });
        queryClient.removeQueries({ queryKey: guildMembersQueryKey(guildId) });
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: guildMembersQueryKey(guildId),
      });
    },
  });
}

export interface SetMemberTierInput {
  userId: string;
  tier: MemberTier;
}

export function useSetMemberTier(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, tier }: SetMemberTierInput) =>
      request<void>(`/api/v1/guilds/${guildId}/members/${userId}/tier`, {
        method: 'PUT',
        body: JSON.stringify({ tier }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: guildMembersQueryKey(guildId),
      });
    },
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
