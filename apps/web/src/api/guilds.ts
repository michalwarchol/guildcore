import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { routes } from '../routes';
import {
  currentUserQueryKey,
  refreshCurrentUser,
  request,
  type UserProfile,
} from './auth';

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
  /** Members with Guildcore open somewhere, the caller included. */
  online: GuildMember[];
  offline: GuildMember[];
}

/** Every member, online first, for views that do not care about presence. */
export function allMembers(list: GuildMemberList | undefined): GuildMember[] {
  return list ? [...list.online, ...list.offline] : [];
}

export const PRESENCE_CHANGED_EVENT = 'user.presence_changed';

export interface PresenceChangedEvent {
  guildId: string;
  userId: string;
  status: 'online' | 'offline';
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

function compareListed(left: GuildMember, right: GuildMember): number {
  const byTier = TIER_RANK[right.tier] - TIER_RANK[left.tier];
  if (byTier !== 0) {
    return byTier;
  }
  const byName = left.displayName.localeCompare(right.displayName);
  return byName !== 0 ? byName : left.username.localeCompare(right.username);
}

function insertSorted(
  members: GuildMember[],
  member: GuildMember,
): GuildMember[] {
  const index = members.findIndex((other) => compareListed(member, other) < 0);
  return index === -1
    ? [...members, member]
    : [...members.slice(0, index), member, ...members.slice(index)];
}

/**
 * Moves a member between the cached online and offline lists. Returns false
 * when the member is not in the cached list (or nothing is cached), so the
 * caller can reload it.
 */
export function applyPresence(
  queryClient: QueryClient,
  guildId: string,
  event: PresenceChangedEvent,
): boolean {
  const list = queryClient.getQueryData<GuildMemberList>(
    guildMembersQueryKey(guildId),
  );
  if (!list) {
    return false;
  }
  const goingOnline = event.status === 'online';
  const [from, to] = goingOnline
    ? [list.offline, list.online]
    : [list.online, list.offline];
  if (to.some((member) => member.id === event.userId)) {
    return true;
  }
  const member = from.find((candidate) => candidate.id === event.userId);
  if (!member) {
    return false;
  }
  const remaining = from.filter((candidate) => candidate.id !== event.userId);
  const moved = insertSorted(to, member);
  queryClient.setQueryData<GuildMemberList>(guildMembersQueryKey(guildId), {
    ...list,
    online: goingOnline ? moved : remaining,
    offline: goingOnline ? remaining : moved,
  });
  return true;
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
        refreshCurrentUser(queryClient);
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
      refreshCurrentUser(queryClient);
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
      refreshCurrentUser(queryClient);
      void navigate(routes.app);
    },
  });
}
