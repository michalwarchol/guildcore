import { Logger, OnModuleInit } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import {
  PresenceService,
  type PresenceStatus,
} from '../presence/presence.service';
import { guildRoom } from './guild-room';
import { GuildsService } from './guilds.service';

export const PRESENCE_CHANGED_EVENT = 'user.presence_changed';

export interface PresenceChangedEvent {
  guildId: string;
  userId: string;
  status: PresenceStatus;
}

/**
 * Takes no messages. Records every authenticated socket in PresenceService and
 * tells the rooms of the user's guilds (`guild:{id}`, joined with
 * `guild.subscribe`) when they come online or go offline. Only members who
 * share a guild with the user hear about it.
 */
@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class PresenceGateway
  implements
    OnGatewayInit,
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleInit
{
  private readonly logger = new Logger(PresenceGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly presence: PresenceService,
    private readonly guilds: GuildsService,
  ) {}

  afterInit(server: Server): void {
    this.server = server;
  }

  onModuleInit(): void {
    this.presence.onChange((userId, status) => {
      void this.announce(userId, status);
    });
  }

  async handleConnection(socket: Socket): Promise<void> {
    const userId = socketUserId(socket);
    if (!userId) {
      return;
    }
    try {
      if (await this.presence.connect(socket.id, userId)) {
        await this.announce(userId, 'online');
      }
    } catch {
      this.logger.error('Unable to record a connection');
    }
  }

  async handleDisconnect(socket: Socket): Promise<void> {
    const userId = socketUserId(socket);
    if (!userId) {
      return;
    }
    try {
      if (await this.presence.disconnect(socket.id, userId)) {
        await this.announce(userId, 'offline');
      }
    } catch {
      this.logger.error('Unable to record a disconnection');
    }
  }

  private async announce(
    userId: string,
    status: PresenceStatus,
  ): Promise<void> {
    try {
      const guildIds = await this.guilds.guildIdsForUser(userId);
      for (const guildId of guildIds) {
        const event: PresenceChangedEvent = { guildId, userId, status };
        this.server?.to(guildRoom(guildId)).emit(PRESENCE_CHANGED_EVENT, event);
      }
    } catch {
      this.logger.error('Unable to announce a presence change');
    }
  }
}

function socketUserId(socket: Socket): string | null {
  const userId: unknown = socket.data.userId;
  return typeof userId === 'string' && userId.length > 0 ? userId : null;
}
