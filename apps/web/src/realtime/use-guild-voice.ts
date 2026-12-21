import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  allMembers,
  guildMembersQueryKey,
  type GuildMemberList,
} from '../api/guilds';
import {
  applyVoiceParticipants,
  guildVoiceQueryKey,
  VOICE_PARTICIPANTS_EVENT,
  type VoiceParticipantsEvent,
} from '../api/voice';
import { releaseGuildRoom, retainGuildRoom } from './guild-room';
import {
  releaseMessagesSocket,
  retainMessagesSocket,
  type SubscribeAck,
} from './messages-socket';

/**
 * Keeps who is in the open guild's voice channels current, on the guild's
 * room (see guild-room.ts). The list is reloaded every time that room is
 * joined: after a reconnect, on coming back to a guild, and once at the start
 * for changes that fell between loading and joining.
 */
export function useGuildVoiceSocket(guildId: string): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (guildId === '') {
      return;
    }
    const socket = retainMessagesSocket();
    retainGuildRoom(guildId);
    let active = true;

    function subscribe(): void {
      socket.emit('guild.subscribe', { guildId }, (ack: SubscribeAck) => {
        if (active && ack.ok) {
          void queryClient.invalidateQueries({
            queryKey: guildVoiceQueryKey(guildId),
          });
        }
      });
    }

    function onParticipants(event: VoiceParticipantsEvent): void {
      if (event.guildId !== guildId) {
        return;
      }
      applyVoiceParticipants(queryClient, event);
      reloadUnknownMembers(event);
    }

    /** Names come from the member list, which may predate a new member. */
    function reloadUnknownMembers(event: VoiceParticipantsEvent): void {
      const members = queryClient.getQueryData<GuildMemberList>(
        guildMembersQueryKey(guildId),
      );
      if (!members) {
        return;
      }
      const known = new Set(allMembers(members).map((member) => member.id));
      if (event.participants.some(({ userId }) => !known.has(userId))) {
        void queryClient.invalidateQueries({
          queryKey: guildMembersQueryKey(guildId),
        });
      }
    }

    socket.on(VOICE_PARTICIPANTS_EVENT, onParticipants);
    socket.on('connect', subscribe);
    if (socket.connected) {
      subscribe();
    }
    return () => {
      active = false;
      releaseGuildRoom(socket, guildId);
      socket.off(VOICE_PARTICIPANTS_EVENT, onParticipants);
      socket.off('connect', subscribe);
      releaseMessagesSocket();
    };
  }, [guildId, queryClient]);
}
