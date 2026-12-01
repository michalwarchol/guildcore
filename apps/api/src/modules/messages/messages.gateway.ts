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
import { channelRoom, MessageBroadcaster } from './message-broadcaster';
import { MessagesService } from './messages.service';

const CHANNEL_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SubscribeResult = { ok: true } | { ok: false; message: string };

@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class MessagesGateway implements OnGatewayInit {
  private readonly logger = new Logger(MessagesGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly messages: MessagesService,
    private readonly broadcaster: MessageBroadcaster,
  ) {}

  afterInit(server: Server): void {
    this.server = server;
    this.broadcaster.bind(this.server);
  }

  @SubscribeMessage('channel.subscribe')
  async subscribe(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
    @Ack() ack: (result: SubscribeResult) => void,
  ): Promise<void> {
    await this.withAck(ack, async () => {
      const requestedId = readChannelId(body);
      const channelId = await this.messages.assertCanRead(
        socketUserId(socket),
        requestedId,
      );
      await socket.join(channelRoom(channelId));
    });
  }

  @SubscribeMessage('channel.unsubscribe')
  async unsubscribe(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
    @Ack() ack: (result: SubscribeResult) => void,
  ): Promise<void> {
    await this.withAck(ack, async () => {
      const channelId = readChannelId(body);
      await socket.leave(channelRoom(channelId));
    });
  }

  private async withAck(
    ack: (result: SubscribeResult) => void,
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
      this.logger.error('Channel subscription failed');
      reply(ack, { ok: false, message: 'Unable to subscribe' });
    }
  }
}

function reply(
  ack: (result: SubscribeResult) => void,
  result: SubscribeResult,
): void {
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

function readChannelId(body: unknown): string {
  if (!isRecord(body) || typeof body.channelId !== 'string') {
    throw new HttpException('channelId is required', 400);
  }
  if (!CHANNEL_ID.test(body.channelId)) {
    throw new HttpException('channelId must be a UUID', 400);
  }
  return body.channelId.toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
