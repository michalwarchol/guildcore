import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from './errors';
import { desktopBridge, type DesktopBridge } from '../desktop';
import { loadCurrentUser, request } from './auth';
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
async function goToSteam(path: string, body?: object): Promise<void> {
  const { redirectUrl } = await request<{ redirectUrl: string }>(path, {
    method: 'POST',
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  window.location.assign(redirectUrl);
}

/**
 * The desktop app stays open while the system browser shows Steam, then
 * trades the answer in at the API.
 */
async function askSteamInBrowser<T extends string>(
  desktop: DesktopBridge,
  path: string,
): Promise<T | 'cancelled' | 'failed' | 'superseded'> {
  const attempt = await desktop.beginSteam();
  const { redirectUrl } = await request<{ redirectUrl: string }>(
    `${path}/start`,
    { method: 'POST', body: JSON.stringify(attempt) },
  );
  const answer = await desktop.openSteam(redirectUrl);
  if ('outcome' in answer) {
    return answer.outcome;
  }
  const { outcome } = await request<{ outcome: T }>(`${path}/complete`, {
    method: 'POST',
    body: JSON.stringify(answer),
  });
  return outcome;
}

/**
 * Resolves with the outcome in the desktop app. In a browser it resolves with
 * null as the page is left, and the outcome comes back in the address.
 */
export function useStartSteamLink() {
  return useMutation({
    mutationFn: async (): Promise<SteamLinkOutcome | 'superseded' | null> => {
      const desktop = desktopBridge();
      if (desktop) {
        return askSteamInBrowser<SteamLinkOutcome>(
          desktop,
          '/api/v1/integrations/steam/desktop',
        );
      }
      await goToSteam('/api/v1/integrations/steam/link');
      return null;
    },
  });
}

/** Like `useStartSteamLink`; in a browser the API also keeps the invitation. */
export function useStartSteamLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      inviteToken: string | null,
    ): Promise<SteamLoginOutcome | 'signed_in' | 'superseded' | null> => {
      const desktop = desktopBridge();
      if (desktop) {
        const outcome = await askSteamInBrowser<
          SteamLoginOutcome | 'signed_in'
        >(desktop, '/api/v1/auth/steam/desktop');
        if (outcome === 'signed_in') {
          await loadCurrentUser(queryClient);
        }
        return outcome;
      }
      await goToSteam(
        '/api/v1/auth/steam/login',
        inviteToken ? { inviteToken } : {},
      );
      return null;
    },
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
