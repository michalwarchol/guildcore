import { HttpException, Logger } from '@nestjs/common';
import {
  Ack,
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { EventBroadcaster, guildRoom } from './event-broadcaster';
import { EventsService } from './events.service';

const GUILD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AckResult = { ok: true } | { ok: false; message: string };

/** Guild rooms carry event.created, event.updated and event.deleted. */
@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class EventsGateway implements OnGatewayInit {
  private readonly logger = new Logger(EventsGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly events: EventsService,
    private readonly broadcaster: EventBroadcaster,
  ) {}

  afterInit(server: Server): void {
    this.server = server;
    this.broadcaster.bind(this.server);
  }

  @SubscribeMessage('guild.subscribe')
  async subscribe(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
    @Ack() ack: (result: AckResult) => void,
  ): Promise<void> {
    await this.withAck(ack, 'Unable to subscribe', async () => {
      const guildId = readGuildId(body);
      await this.events.assertCanSeeGuildEvents(socketUserId(socket), guildId);
      await socket.join(guildRoom(guildId));
    });
  }

  @SubscribeMessage('guild.unsubscribe')
  async unsubscribe(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
    @Ack() ack: (result: AckResult) => void,
  ): Promise<void> {
    await this.withAck(ack, 'Unable to unsubscribe', async () => {
      await socket.leave(guildRoom(readGuildId(body)));
    });
  }

  private async withAck(
    ack: (result: AckResult) => void,
    fallback: string,
    action: () => Promise<void>,
  ): Promise<void> {
    try {
      await action();
      reply(ack, { ok: true });
    } catch (error) {
      if (error instanceof HttpException) {
        reply(ack, { ok: false, message: error.message });
        return;
      }
      this.logger.error(fallback);
      reply(ack, { ok: false, message: fallback });
    }
  }
}

function reply(ack: (result: AckResult) => void, result: AckResult): void {
  if (typeof ack === 'function') {
    ack(result);
  }
}

function socketUserId(socket: Socket): string {
  const userId: unknown = socket.data.userId;
  if (typeof userId !== 'string' || userId.length === 0) {
    throw new HttpException('unauthorized', 401);
  }
  return userId;
}

function readGuildId(body: unknown): string {
  if (
    typeof body !== 'object' ||
    body === null ||
    !('guildId' in body) ||
    typeof body.guildId !== 'string'
  ) {
    throw new HttpException('guildId is required', 400);
  }
  if (!GUILD_ID.test(body.guildId)) {
    throw new HttpException('guildId must be a UUID', 400);
  }
  return body.guildId.toLowerCase();
}
