import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import { MessageResponseDto } from './message.dto';

export function channelRoom(channelId: string): string {
  return `channel:${channelId}`;
}

@Injectable()
export class MessageBroadcaster {
  private server: Server | null = null;

  bind(server: Server): void {
    this.server = server;
  }

  created(message: MessageResponseDto): void {
    this.emit('message.created', message);
  }

  updated(message: MessageResponseDto): void {
    this.emit('message.updated', message);
  }

  deleted(message: MessageResponseDto): void {
    this.emit('message.deleted', message);
  }

  private emit(event: string, message: MessageResponseDto): void {
    this.server?.to(channelRoom(message.channelId)).emit(event, message);
  }
}
