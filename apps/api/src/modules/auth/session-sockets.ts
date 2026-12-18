import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

export function sessionRoom(sessionId: string): string {
  return `session:${sessionId}`;
}

/** Every socket of a user joins this room on connect, for personal events. */
export function userRoom(userId: string): string {
  return `user:${userId}`;
}

/**
 * Closes the Socket.IO connections of revoked sessions. Sockets authenticate
 * only at handshake, so revoking a session must also drop its open sockets.
 */
@Injectable()
export class SessionSockets {
  private server: Server | null = null;

  bind(server: Server): void {
    this.server = server;
  }

  /** Keeps open sockets attached when a session is rotated. */
  move(fromSessionId: string, toSessionId: string): void {
    this.server
      ?.in(sessionRoom(fromSessionId))
      .socketsJoin(sessionRoom(toSessionId));
  }

  /** Takes every socket of the user out of a room they may no longer follow. */
  leaveRoom(userId: string, room: string): void {
    this.server?.in(userRoom(userId)).socketsLeave(room);
  }

  disconnect(sessionIds: readonly string[]): void {
    if (sessionIds.length === 0) {
      return;
    }
    this.server?.in(sessionIds.map(sessionRoom)).disconnectSockets(true);
  }
}
