import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from './errors';
import { request } from './auth';
import { activityQueryKey } from './sessions';

export const steamIntegrationQueryKey = ['integrations', 'steam'] as const;

export const GUILD_STEAM_ACTIVITY_INTERVAL_MS = 120_000;

export type SteamVisibility = 'public' | 'private' | 'unknown';

export type SteamIntegration =
  | { linked: false }
  | {
      linked: true;
      /** SteamID64; always a string, as it does not fit a JavaScript number. */
      steamId: string;
      personaName: string | null;
      avatarUrl: string | null;
      profileUrl: string | null;
      visibility: SteamVisibility;
      showOnProfile: boolean;
      linkedAt: string;
      lastSyncedAt: string | null;
    };

export type LinkedSteamIntegration = Extract<
  SteamIntegration,
  { linked: true }
>;

export interface SteamPlaying {
  gameId: string;
  name: string;
}

export interface SteamGame {
  appId: number;
  name: string;
  iconUrl: string | null;
  playtimeMinutes: number;
  playtime2WeeksMinutes: number;
}

export type SteamLibraryStatus = 'visible' | 'private' | 'unavailable';

export interface MemberSteamProfile {
  profile: {
    personaName: string | null;
    avatarUrl: string | null;
    profileUrl: string | null;
    visibility: SteamVisibility;
    playing: SteamPlaying | null;
  };
  games: {
    status: SteamLibraryStatus;
    recent: SteamGame[];
    shared: SteamGame[];
    /** The viewer's own library; null when viewing yourself. */
    viewerLibrary: SteamLibraryStatus | 'not_linked' | null;
  };
}

export interface GuildSteamActivity {
  members: {
    userId: string;
    personaName: string | null;
    profileUrl: string | null;
    playing: SteamPlaying | null;
  }[];
}

/** Outcomes the API reports after the round trip through Steam. */
export const STEAM_LINK_OUTCOMES = [
  'linked',
  'already_linked',
  'failed',
  'cancelled',
] as const;
export type SteamLinkOutcome = (typeof STEAM_LINK_OUTCOMES)[number];

export const STEAM_LOGIN_OUTCOMES = [
  'not_linked',
  'failed',
  'cancelled',
] as const;
export type SteamLoginOutcome = (typeof STEAM_LOGIN_OUTCOMES)[number];

export const steamOutcomeParam = 'steam';

export function readSteamOutcome<T extends string>(
  value: string | null,
  outcomes: readonly T[],
): T | null {
  return outcomes.find((outcome) => outcome === value) ?? null;
}

export function memberSteamQueryKey(userId: string) {
  return ['users', userId, 'steam'] as const;
}

export function guildSteamActivityQueryKey(guildId: string) {
  return ['guilds', guildId, 'steam-activity'] as const;
}

export function useSteamIntegration() {
  return useQuery({
    queryKey: steamIntegrationQueryKey,
    queryFn: () => request<SteamIntegration>('/api/v1/integrations/steam'),
  });
}

/** Leaves the app for Steam; the API brings the browser back afterwards. */
function goToSteam({ redirectUrl }: { redirectUrl: string }): void {
  window.location.assign(redirectUrl);
}

export function useStartSteamLink() {
  return useMutation({
    mutationFn: () =>
      request<{ redirectUrl: string }>('/api/v1/integrations/steam/link', {
        method: 'POST',
      }),
    onSuccess: goToSteam,
  });
}

export function useStartSteamLogin() {
  return useMutation({
    mutationFn: (inviteToken: string | null) =>
      request<{ redirectUrl: string }>('/api/v1/auth/steam/login', {
        method: 'POST',
        body: JSON.stringify(inviteToken ? { inviteToken } : {}),
      }),
    onSuccess: goToSteam,
  });
}

export function useUpdateSteamSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (showOnProfile: boolean) =>
      request<SteamIntegration>('/api/v1/integrations/steam', {
        method: 'PATCH',
        body: JSON.stringify({ showOnProfile }),
      }),
    onSuccess: (integration) => {
      queryClient.setQueryData(steamIntegrationQueryKey, integration);
    },
  });
}

export function useUnlinkSteam() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (currentPassword: string) =>
      request<void>('/api/v1/integrations/steam', {
        method: 'DELETE',
        body: JSON.stringify({ currentPassword }),
      }),
    onSuccess: () => {
      queryClient.setQueryData<SteamIntegration>(steamIntegrationQueryKey, {
        linked: false,
      });
      void queryClient.invalidateQueries({ queryKey: activityQueryKey });
    },
  });
}

export function useGuildSteamActivity(guildId: string) {
  return useQuery({
    queryKey: guildSteamActivityQueryKey(guildId),
    queryFn: () =>
      request<GuildSteamActivity>(`/api/v1/guilds/${guildId}/steam-activity`),
    refetchInterval: GUILD_STEAM_ACTIVITY_INTERVAL_MS,
    refetchIntervalInBackground: false,
    staleTime: GUILD_STEAM_ACTIVITY_INTERVAL_MS / 2,
  });
}

/** A member's Steam profile; null when they have none you may see. */
export function useMemberSteamProfile(userId: string, enabled = true) {
  return useQuery({
    queryKey: memberSteamQueryKey(userId),
    enabled,
    queryFn: async () => {
      try {
        return await request<MemberSteamProfile>(
          `/api/v1/users/${userId}/steam`,
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    },
  });
}
