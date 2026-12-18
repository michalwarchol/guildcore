import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ChannelAccessService } from '../channels/channel-access.service';
import { GuildsService } from '../guilds/guilds.service';
import { Permission, hasPermission } from '../guilds/permissions';
import { ReadStateBroadcaster } from './read-state-broadcaster';
import type {
  ChannelActivityEvent,
  GuildReadStateResponseDto,
} from './read-state.dto';
import { ReadStateRepository } from './read-state.repository';

/**
 * Which text channels have messages a user has not read. A channel is unread
 * when its newest message comes after the user's marker in history order,
 * `(created_at, id)`. Markers only move forward and exist only for channels
 * the user has read or posted in; the join time stands in for the rest.
 */
@Injectable()
export class ReadStateService {
  constructor(
    private readonly access: ChannelAccessService,
    private readonly guilds: GuildsService,
    private readonly markers: ReadStateRepository,
    private readonly broadcaster: ReadStateBroadcaster,
  ) {}

  async forGuild(
    userId: string,
    guildId: string,
  ): Promise<GuildReadStateResponseDto> {
    await this.assertCanView(userId, guildId, 'Guild not found');
    const rows = await this.markers.forGuild(userId, guildId);
    return {
      channels: rows.map((row) => ({
        channelId: row.channelId,
        lastMessageId: row.lastMessageId,
        lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
        lastReadAt: row.lastReadAt.toISOString(),
        lastReadMessageId: row.lastReadMessageId,
      })),
    };
  }

  /**
   * Moves the caller's marker to a message they have seen. Repeats and older
   * messages change nothing, so retries and stale tabs are harmless.
   */
  async markRead(
    userId: string,
    channelId: string,
    messageId: string,
  ): Promise<void> {
    const channel = await this.access.requireTextChannel(channelId);
    await this.assertCanView(userId, channel.guildId, 'Channel not found');
    const id = messageId.toLowerCase();
    const moved = await this.markers.advanceToMessage(userId, channel.id, id);
    if (!moved) {
      if (!(await this.markers.messageInChannel(channel.id, id))) {
        throw new NotFoundException('Message not found');
      }
      return;
    }
    this.broadcaster.read(userId, {
      guildId: channel.guildId,
      channelId: channel.id,
      lastReadAt: moved.lastReadAt.toISOString(),
      lastReadMessageId: moved.lastReadMessageId,
    });
  }

  /**
   * Marks a message the user just posted as read for them, inside the
   * caller's transaction, so their own messages never make a channel unread.
   */
  async advanceWith(
    manager: EntityManager,
    userId: string,
    message: { id: string; channelId: string; createdAt: Date },
  ): Promise<void> {
    await this.markers.advanceWith(manager, userId, message.channelId, message);
  }

  /** Call once the message has committed. */
  announceActivity(event: ChannelActivityEvent): void {
    this.broadcaster.activity(event);
  }

  private async assertCanView(
    userId: string,
    guildId: string,
    notFound: string,
  ): Promise<void> {
    const granted = await this.guilds.permissionsFor(userId, guildId);
    if (granted === null) {
      throw new NotFoundException(notFound);
    }
    if (!hasPermission(granted, Permission.VIEW_CHANNEL)) {
      throw new ForbiddenException('Missing permission');
    }
  }
}
