import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import { userRoom } from '../auth/session-sockets';
import { guildRoom } from '../guilds/guild-room';
import type { ChannelActivityEvent, ChannelReadEvent } from './read-state.dto';

export const CHANNEL_ACTIVITY_EVENT = 'channel.activity';
export const CHANNEL_READ_EVENT = 'channel.read';

@Injectable()
export class ReadStateBroadcaster {
  private server: Server | null = null;

  bind(server: Server): void {
    this.server = server;
  }

  /** One small event per message for the whole guild room, not per member. */
  activity(event: ChannelActivityEvent): void {
    this.server
      ?.to(guildRoom(event.guildId))
      .emit(CHANNEL_ACTIVITY_EVENT, event);
  }

  /** Lets the user's other tabs and devices follow a marker that moved. */
  read(userId: string, event: ChannelReadEvent): void {
    this.server?.to(userRoom(userId)).emit(CHANNEL_READ_EVENT, event);
  }
}
