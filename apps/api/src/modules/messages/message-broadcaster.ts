import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import { MessageAuthorResponseDto, MessageResponseDto } from './message.dto';

export const TYPING_EVENT = 'channel.typing';

export type TypingEvent =
  | { channelId: string; typing: true; user: MessageAuthorResponseDto }
  | { channelId: string; typing: false; userId: string };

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

  /** Tells the channel that a user is typing; the sending socket is skipped. */
  typingStarted(
    exceptSocketId: string,
    channelId: string,
    user: MessageAuthorResponseDto,
  ): void {
    this.emitTyping(exceptSocketId, { channelId, typing: true, user });
  }

  typingStopped(
    exceptSocketId: string,
    channelId: string,
    userId: string,
  ): void {
    this.emitTyping(exceptSocketId, { channelId, typing: false, userId });
  }

  private emitTyping(exceptSocketId: string, event: TypingEvent): void {
    this.server
      ?.to(channelRoom(event.channelId))
      .except(exceptSocketId)
      .emit(TYPING_EVENT, event);
  }

  private emit(event: string, message: MessageResponseDto): void {
    this.server?.to(channelRoom(message.channelId)).emit(event, message);
  }
}
