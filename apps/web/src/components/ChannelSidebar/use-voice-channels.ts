import { useCallback, useMemo, useState } from 'react';
import { useCurrentUser } from '../../api/auth';
import { allMembers, useGuildMembers } from '../../api/guilds';
import { useDisconnectFromVoice, useGuildVoice } from '../../api/voice';
import { useGuildVoiceSocket } from '../../realtime/use-guild-voice';
import {
  FULL_VOLUME,
  setParticipantVolume,
  useParticipantVolumes,
} from '../../voice/participant-volume';
import { useVoiceSession, type VoicePerson } from '../../voice/voice-session';
import type { VoiceListEntry } from '../VoiceParticipantList/VoiceParticipantList';

const DISCONNECT_FAILED = 'That member could not be disconnected.';

export type VoiceChannels = {
  /** The voice channel this user is in or joining. */
  currentChannelId: string | null;
  participantsOf: (channelId: string) => VoiceListEntry[];
  disconnect: (channelId: string, userId: string) => void;
  /** Changes how loud this user hears someone, in this browser only. */
  setVolume: (userId: string, volume: number) => void;
  error: string | null;
  dismissError: () => void;
};

/** Who is in the guild's voice channels, and taking them out. */
export function useVoiceChannels(guildId: string): VoiceChannels {
  const voice = useGuildVoice(guildId);
  const members = useGuildMembers(guildId).data;
  const currentUserId = useCurrentUser().data?.id;
  const session = useVoiceSession();
  const volumes = useParticipantVolumes();
  const disconnectMember = useDisconnectFromVoice(guildId);
  useGuildVoiceSocket(guildId);
  const [error, setError] = useState<string | null>(null);
  const dismissError = useCallback(() => setError(null), []);
  const memberById = useMemo(
    () => new Map(allMembers(members).map((member) => [member.id, member])),
    [members],
  );
  const currentChannelId = session.call?.channelId ?? null;

  function peopleIn(
    channelId: string,
  ): readonly (Partial<VoicePerson> & { userId: string })[] {
    // Inside the call, LiveKit knows first, and also who is muted or speaking.
    if (channelId === currentChannelId && session.people.length > 0) {
      return session.people;
    }
    return (
      voice.data?.channels.find((roster) => roster.channelId === channelId)
        ?.participants ?? []
    );
  }

  return {
    currentChannelId,
    participantsOf: (channelId) =>
      peopleIn(channelId).map(({ userId, muted, speaking }) => {
        const member = memberById.get(userId);
        return {
          userId,
          displayName: member?.displayName ?? 'Member',
          avatarUrl: member?.avatarUrl ?? null,
          tier: member?.tier,
          muted,
          speaking,
          canDisconnect:
            members?.canManageMembers === true &&
            userId !== members.ownerId &&
            userId !== currentUserId,
          volume:
            channelId === currentChannelId &&
            currentUserId !== undefined &&
            userId !== currentUserId
              ? (volumes.get(userId) ?? FULL_VOLUME)
              : undefined,
        };
      }),
    disconnect(channelId, userId) {
      setError(null);
      disconnectMember.mutate(
        { channelId, userId },
        { onError: () => setError(DISCONNECT_FAILED) },
      );
    },
    setVolume: setParticipantVolume,
    error,
    dismissError,
  };
}
