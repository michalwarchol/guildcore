import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { SessionService } from './session.service';
import { sessionRoom, SessionSockets, userRoom } from './session-sockets';
import { readCookie, SESSION_COOKIE } from './session-token';

@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class SessionGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(SessionGateway.name);

  constructor(
    private readonly sessions: SessionService,
    private readonly sessionSockets: SessionSockets,
  ) {}

  afterInit(server: Server): void {
    this.sessionSockets.bind(server);
    server.use((socket, next) => {
      const token = readCookie(socket.handshake.headers.cookie, SESSION_COOKIE);
      void this.sessions
        .resolve(token, { rotate: false })
        .then((resolved) => {
          if (!resolved) {
            next(new Error('unauthorized'));
            return;
          }
          socket.data.userId = resolved.user.id;
          socket.data.sessionId = resolved.sessionId;
          next();
        })
        .catch((error: unknown) => {
          this.logger.error('Session handshake failed');
          next(error instanceof Error ? error : new Error('unauthorized'));
        });
    });
  }

  async handleConnection(socket: Socket): Promise<void> {
    const sessionId: unknown = socket.data.sessionId;
    const userId: unknown = socket.data.userId;
    const rooms: string[] = [];
    if (typeof sessionId === 'string') {
      rooms.push(sessionRoom(sessionId));
    }
    if (typeof userId === 'string') {
      rooms.push(userRoom(userId));
    }
    if (rooms.length > 0) {
      await socket.join(rooms);
    }
  }
}
