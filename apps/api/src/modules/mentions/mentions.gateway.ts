import {
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server } from 'socket.io';
import { MentionBroadcaster } from './mention-broadcaster';

/**
 * Takes no messages: every socket joins its own `user:{id}` room on connect
 * (SessionGateway), and mention counts are pushed there.
 */
@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class MentionsGateway implements OnGatewayInit {
  @WebSocketServer()
  server: Server;

  constructor(private readonly broadcaster: MentionBroadcaster) {}

  afterInit(server: Server): void {
    this.server = server;
    this.broadcaster.bind(server);
  }
}
