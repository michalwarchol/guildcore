import {
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server } from 'socket.io';
import { NotificationBroadcaster } from './notification-broadcaster';

/**
 * Takes no messages: every socket joins its own `user:{id}` room on connect
 * (SessionGateway), and notifications are pushed there.
 */
@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class NotificationsGateway implements OnGatewayInit {
  @WebSocketServer()
  server: Server;

  constructor(private readonly broadcaster: NotificationBroadcaster) {}

  afterInit(server: Server): void {
    this.server = server;
    this.broadcaster.bind(server);
  }
}
