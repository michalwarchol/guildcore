import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { routes } from '../routes';
import { refreshCurrentUser, request } from './auth';
import { guildsQueryKey, type Guild } from './guilds';

export const inviteTokenParam = 'inviteToken';

export interface CreatedInvitation {
  id: string;
  token: string;
  expiresAt: string;
}

export interface InvitationPreview {
  guild: {
    id: string;
    name: string;
  };
  expiresAt: string;
  alreadyMember: boolean;
}

export function withInviteToken(path: string, token: string | null): string {
  if (!token) {
    return path;
  }
  const params = new URLSearchParams();
  params.set(inviteTokenParam, token);
  return `${path}?${params.toString()}`;
}

export function inviteLink(token: string): string {
  // The desktop app's own address means nothing to whoever gets the link.
  const webUrl = import.meta.env.VITE_WEB_URL ?? window.location.origin;
  return new URL(withInviteToken(routes.app, token), webUrl).href;
}

export function useCreateInvitation() {
  return useMutation({
    mutationFn: (guildId: string) =>
      request<CreatedInvitation>(`/api/v1/guilds/${guildId}/invitations`, {
        method: 'POST',
      }),
  });
}

export interface InvitationSummary {
  id: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
}

export function guildInvitationsQueryKey(guildId: string) {
  return ['guilds', guildId, 'invitations'] as const;
}

export function useGuildInvitations(guildId: string) {
  return useQuery({
    queryKey: guildInvitationsQueryKey(guildId),
    queryFn: () =>
      request<InvitationSummary[]>(`/api/v1/guilds/${guildId}/invitations`),
    enabled: Boolean(guildId),
  });
}

export function useRevokeInvitation(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      request<void>(`/api/v1/guilds/${guildId}/invitations/${invitationId}`, {
        method: 'DELETE',
      }),
    onSuccess: (_result, invitationId) => {
      queryClient.setQueryData<InvitationSummary[]>(
        guildInvitationsQueryKey(guildId),
        (current) => current?.filter((item) => item.id !== invitationId),
      );
    },
  });
}

export function invitationPreviewQueryKey(token: string | null) {
  return ['invitations', token] as const;
}

export function useInvitationPreview(token: string | null, enabled: boolean) {
  return useQuery({
    queryKey: invitationPreviewQueryKey(token),
    queryFn: () =>
      request<InvitationPreview>(
        `/api/v1/invitations/${encodeURIComponent(token ?? '')}`,
      ),
    enabled: enabled && Boolean(token),
    retry: false,
  });
}

export function useAcceptInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string) =>
      request<Guild>(
        `/api/v1/invitations/${encodeURIComponent(token)}/accept`,
        { method: 'POST' },
      ),
    onSuccess: (guild) => {
      queryClient.setQueryData<Guild[]>(guildsQueryKey, (current) => {
        if (!current) {
          return [guild];
        }
        if (current.some((item) => item.id === guild.id)) {
          return current.map((item) => (item.id === guild.id ? guild : item));
        }
        return [...current, guild];
      });
      refreshCurrentUser(queryClient);
    },
  });
}
