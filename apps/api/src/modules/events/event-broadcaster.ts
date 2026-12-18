import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import { guildRoom } from '../guilds/guild-room';
import { EventDeletedDto, EventResponseDto } from './event.dto';

export { guildRoom };

@Injectable()
export class EventBroadcaster {
  private server: Server | null = null;

  bind(server: Server): void {
    this.server = server;
  }

  created(event: EventResponseDto): void {
    this.server?.to(guildRoom(event.guildId)).emit('event.created', event);
  }

  updated(event: EventResponseDto): void {
    this.server?.to(guildRoom(event.guildId)).emit('event.updated', event);
  }

  deleted(event: EventDeletedDto): void {
    this.server?.to(guildRoom(event.guildId)).emit('event.deleted', event);
  }
}
