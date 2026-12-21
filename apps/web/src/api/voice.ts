import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  joinVoice,
  VOICE_NOTICES,
  type VoiceAccess,
} from '../voice/voice-session';
import { request } from './auth';
import type { Channel } from './channels';
import { ApiError, FORM_MESSAGES } from './errors';

export interface VoiceParticipant {
  userId: string;
  joinedAt: string;
}

export interface VoiceRoster {
  channelId: string;
  participants: VoiceParticipant[];
}

export interface GuildVoice {
  /** Only channels with someone in them. */
  channels: VoiceRoster[];
}

export const VOICE_PARTICIPANTS_EVENT = 'voice.participants_changed';

/** Everyone in the channel now, never a difference. */
export interface VoiceParticipantsEvent extends VoiceRoster {
  guildId: string;
}

export function guildVoiceQueryKey(guildId: string) {
  return ['guilds', guildId, 'voice'] as const;
}

export function useGuildVoice(guildId: string) {
  return useQuery({
    queryKey: guildVoiceQueryKey(guildId),
    queryFn: () => request<GuildVoice>(`/api/v1/guilds/${guildId}/voice`),
    enabled: guildId !== '',
    // The guild room keeps it current; it is reloaded when that is joined.
    staleTime: Infinity,
  });
}

export function applyVoiceParticipants(
  queryClient: QueryClient,
  event: VoiceParticipantsEvent,
): void {
  queryClient.setQueryData<GuildVoice>(
    guildVoiceQueryKey(event.guildId),
    (current) => {
      if (!current) {
        return current;
      }
      const others = current.channels.filter(
        (roster) => roster.channelId !== event.channelId,
      );
      return {
        channels:
          event.participants.length === 0
            ? others
            : [
                ...others,
                {
                  channelId: event.channelId,
                  participants: event.participants,
                },
              ],
      };
    },
  );
}

export function joinVoiceChannel(
  channel: Pick<Channel, 'id' | 'guildId' | 'name'>,
): Promise<void> {
  return joinVoice(
    {
      guildId: channel.guildId,
      channelId: channel.id,
      channelName: channel.name,
    },
    () =>
      request<VoiceAccess>(`/api/v1/voice/channels/${channel.id}/join`, {
        method: 'POST',
      }),
    joinErrorMessage,
  );
}

function joinErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return VOICE_NOTICES.failed;
  }
  switch (error.status) {
    case 403:
      return 'You cannot join this voice channel.';
    case 404:
      return 'That voice channel is no longer available.';
    case 429:
      return FORM_MESSAGES.throttled;
    case 503:
      return 'Voice is not available right now.';
    default:
      return VOICE_NOTICES.failed;
  }
}

/** Takes a member out of a voice channel; the list follows over the socket. */
export function useDisconnectFromVoice(guildId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { channelId: string; userId: string }) =>
      request<void>(
        `/api/v1/voice/channels/${input.channelId}/participants/${input.userId}`,
        { method: 'DELETE' },
      ),
    onError: () => {
      // They may have left already: show who is really there.
      void queryClient.invalidateQueries({
        queryKey: guildVoiceQueryKey(guildId),
      });
    },
  });
}
