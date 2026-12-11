import { HttpException, Logger } from '@nestjs/common';
import {
  Ack,
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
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

type AckResult = { ok: true } | { ok: false; message: string };

@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class MessagesGateway implements OnGatewayInit, OnGatewayDisconnect {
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

  handleDisconnect(socket: Socket): void {
    const userId = optionalUserId(socket);
    const channels = typingChannels(socket);
    if (userId) {
      for (const channelId of channels) {
        this.broadcaster.typingStopped(socket.id, channelId, userId);
      }
    }
    channels.clear();
  }

  @SubscribeMessage('channel.subscribe')
  async subscribe(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
    @Ack() ack: (result: AckResult) => void,
  ): Promise<void> {
    await this.withAck(ack, 'Unable to subscribe', async () => {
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
    @Ack() ack: (result: AckResult) => void,
  ): Promise<void> {
    await this.withAck(ack, 'Unable to unsubscribe', async () => {
      const channelId = readChannelId(body);
      this.stopTyping(socket, channelId);
      await socket.leave(channelRoom(channelId));
    });
  }

  @SubscribeMessage('channel.typing.start')
  async typingStart(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
    @Ack() ack: (result: AckResult) => void,
  ): Promise<void> {
    await this.withAck(ack, 'Unable to update typing state', async () => {
      const channelId = readChannelId(body);
      if (!socket.rooms.has(channelRoom(channelId))) {
        throw new HttpException('Not subscribed', 403);
      }
      const author = await this.messages.typingAuthor(
        socketUserId(socket),
        channelId,
      );
      typingChannels(socket).add(channelId);
      this.broadcaster.typingStarted(socket.id, channelId, author);
    });
  }

  @SubscribeMessage('channel.typing.stop')
  async typingStop(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
    @Ack() ack: (result: AckResult) => void,
  ): Promise<void> {
    await this.withAck(ack, 'Unable to update typing state', () => {
      this.stopTyping(socket, readChannelId(body));
      return Promise.resolve();
    });
  }

  private stopTyping(socket: Socket, channelId: string): void {
    const channels = typingChannels(socket);
    if (!channels.delete(channelId)) {
      return;
    }
    this.broadcaster.typingStopped(socket.id, channelId, socketUserId(socket));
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

function optionalUserId(socket: Socket): string | null {
  const userId: unknown = socket.data.userId;
  return typeof userId === 'string' && userId.length > 0 ? userId : null;
}

function socketUserId(socket: Socket): string {
  const userId = optionalUserId(socket);
  if (!userId) {
    throw new HttpException('unauthorized', 401);
  }
  return userId;
}

/** Channels this socket has announced typing in and not yet stopped. */
function typingChannels(socket: Socket): Set<string> {
  const data = socket.data as { typing?: Set<string> };
  data.typing ??= new Set<string>();
  return data.typing;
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
