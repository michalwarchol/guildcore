import {
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server } from 'socket.io';
import { VoiceBroadcaster } from './voice-broadcaster';

/**
 * Takes no messages and carries no audio. `voice.participants_changed` goes to
 * `guild:{id}`, which clients join with `guild.subscribe` (EventsGateway).
 */
@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class VoiceGateway implements OnGatewayInit {
  @WebSocketServer()
  server: Server;

  constructor(private readonly broadcaster: VoiceBroadcaster) {}

  afterInit(server: Server): void {
    this.server = server;
    this.broadcaster.bind(server);
  }
}
