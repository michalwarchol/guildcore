import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import { guildRoom } from '../guilds/guild-room';
import type { VoiceParticipantsEvent } from './voice.dto';

export const VOICE_PARTICIPANTS_EVENT = 'voice.participants_changed';

@Injectable()
export class VoiceBroadcaster {
  private server: Server | null = null;

  bind(server: Server): void {
    this.server = server;
  }

  participantsChanged(event: VoiceParticipantsEvent): void {
    this.server
      ?.to(guildRoom(event.guildId))
      .emit(VOICE_PARTICIPANTS_EVENT, event);
  }
}
