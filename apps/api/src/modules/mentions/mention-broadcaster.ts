import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import { userRoom } from '../auth/session-sockets';
import type { MentionCountEvent } from './mention.dto';

export const MENTION_COUNT_EVENT = 'mention.count';

@Injectable()
export class MentionBroadcaster {
  private server: Server | null = null;

  bind(server: Server): void {
    this.server = server;
  }

  /** The authoritative count, never a delta, so a repeat changes nothing. */
  count(userId: string, event: MentionCountEvent): void {
    this.server?.to(userRoom(userId)).emit(MENTION_COUNT_EVENT, event);
  }
}
