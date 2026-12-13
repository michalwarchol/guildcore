import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

export function sessionRoom(sessionId: string): string {
  return `session:${sessionId}`;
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

  disconnect(sessionIds: readonly string[]): void {
    if (sessionIds.length === 0) {
      return;
    }
    this.server?.in(sessionIds.map(sessionRoom)).disconnectSockets(true);
  }
}
