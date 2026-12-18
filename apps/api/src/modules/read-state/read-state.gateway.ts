import {
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server } from 'socket.io';
import { ReadStateBroadcaster } from './read-state-broadcaster';

/**
 * Takes no messages. `channel.activity` goes to `guild:{id}`, which clients
 * join with `guild.subscribe` (EventsGateway); marker moves go to the user's
 * own `user:{id}` room, joined on connect (SessionGateway).
 */
@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class ReadStateGateway implements OnGatewayInit {
  @WebSocketServer()
  server: Server;

  constructor(private readonly broadcaster: ReadStateBroadcaster) {}

  afterInit(server: Server): void {
    this.server = server;
    this.broadcaster.bind(server);
  }
}
