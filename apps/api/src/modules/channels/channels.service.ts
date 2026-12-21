import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { GameTagsService } from '../game-tags/game-tags.service';
import { GuildsService } from '../guilds/guilds.service';
import { Permission, hasPermission } from '../guilds/permissions';
import { ChannelSection } from './channel-section.entity';
import { Channel, ChannelType } from './channel.entity';

export interface NewChannel {
  name: string;
  type: ChannelType;
  emoji: string;
  gameTag?: string | null;
}

export interface ChannelPatch {
  name?: string;
  emoji?: string;
  gameTag?: string | null;
  sectionId?: string | null;
}

export type ChannelDeletedListener = (channelId: string) => void;

@Injectable()
export class ChannelsService {
  private readonly deletedListeners: ChannelDeletedListener[] = [];

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(Channel)
    private readonly channels: Repository<Channel>,
    @InjectRepository(ChannelSection)
    private readonly sections: Repository<ChannelSection>,
    private readonly guilds: GuildsService,
    private readonly gameTags: GameTagsService,
  ) {}

  /** Called after a channel is deleted on its own, not with its guild. */
  onDeleted(listener: ChannelDeletedListener): void {
    this.deletedListeners.push(listener);
  }

  async createChannel(
    userId: string,
    guildId: string,
    input: NewChannel,
  ): Promise<Channel> {
    await this.guilds.assertPermission(
      userId,
      guildId,
      Permission.MANAGE_CHANNELS,
    );
    const gameTag = input.gameTag ?? null;
    await this.gameTags.assertKnown(gameTag);
    const position = await this.nextChannelPosition(guildId, null);
    return this.channels.save(
      this.channels.create({
        guildId,
        sectionId: null,
        name: input.name,
        type: input.type,
        emoji: input.emoji,
        gameTag,
        position,
      }),
    );
  }

  async tree(
    userId: string,
    guildId: string,
  ): Promise<{
    sections: ChannelSection[];
    channels: Channel[];
    canManage: boolean;
  }> {
    const granted = await this.guilds.permissionsFor(userId, guildId);
    if (granted === null) {
      throw new NotFoundException('Guild not found');
    }
    if (!hasPermission(granted, Permission.VIEW_CHANNEL)) {
      throw new ForbiddenException('Missing permission');
    }
    const [sections, channels] = await Promise.all([
      this.sections.find({
        where: { guildId },
        order: { position: 'ASC', id: 'ASC' },
      }),
      this.channels.find({
        where: { guildId },
        order: { position: 'ASC', id: 'ASC' },
      }),
    ]);
    return {
      sections,
      channels,
      canManage: hasPermission(granted, Permission.MANAGE_CHANNELS),
    };
  }

  async updateChannel(
    userId: string,
    channelId: string,
    patch: ChannelPatch,
  ): Promise<Channel> {
    const channel = await this.requireChannel(channelId);
    await this.guilds.assertPermission(
      userId,
      channel.guildId,
      Permission.MANAGE_CHANNELS,
    );
    if (patch.name !== undefined) {
      channel.name = patch.name;
    }
    if (patch.emoji !== undefined) {
      channel.emoji = patch.emoji;
    }
    if (patch.gameTag !== undefined) {
      await this.gameTags.assertKnown(patch.gameTag);
      channel.gameTag = patch.gameTag;
    }
    if (
      patch.sectionId !== undefined &&
      patch.sectionId !== channel.sectionId
    ) {
      if (patch.sectionId !== null) {
        await this.requireSection(channel.guildId, patch.sectionId);
      }
      channel.sectionId = patch.sectionId;
      channel.position = await this.nextChannelPosition(
        channel.guildId,
        patch.sectionId,
      );
    }
    return this.channels.save(channel);
  }

  async deleteChannel(userId: string, channelId: string): Promise<void> {
    const channel = await this.requireChannel(channelId);
    await this.guilds.assertPermission(
      userId,
      channel.guildId,
      Permission.MANAGE_CHANNELS,
    );
    await this.channels.delete({ id: channel.id });
    for (const listener of this.deletedListeners) {
      listener(channel.id);
    }
  }

  async createSection(
    userId: string,
    guildId: string,
    name: string,
    channelIds: string[],
  ): Promise<{ section: ChannelSection; channels: Channel[] }> {
    await this.guilds.assertPermission(
      userId,
      guildId,
      Permission.MANAGE_CHANNELS,
    );
    const uniqueIds = [...new Set(channelIds)];
    return this.dataSource.transaction(async (manager) => {
      const channels = await this.channelsInGuild(manager, guildId, uniqueIds);
      const position = await this.nextSectionPosition(manager, guildId);
      const section = await manager.getRepository(ChannelSection).save(
        manager.getRepository(ChannelSection).create({
          guildId,
          name,
          position,
        }),
      );
      const ordered = uniqueIds.map((id, index) => {
        const channel = channels.get(id);
        if (!channel) {
          throw new NotFoundException('Channel not found');
        }
        channel.sectionId = section.id;
        channel.position = index;
        return channel;
      });
      if (ordered.length > 0) {
        await manager.getRepository(Channel).save(ordered);
      }
      return { section, channels: ordered };
    });
  }

  async reorderSections(
    userId: string,
    guildId: string,
    sectionIds: string[],
  ): Promise<void> {
    await this.guilds.assertPermission(
      userId,
      guildId,
      Permission.MANAGE_CHANNELS,
    );
    if (new Set(sectionIds).size !== sectionIds.length) {
      throw new BadRequestException(
        'Section order must list each section once',
      );
    }
    await this.dataSource.transaction(async (manager) => {
      const sections = await manager.getRepository(ChannelSection).find({
        where: { guildId },
      });
      const known = new Set(sections.map((section) => section.id));
      const matches =
        sections.length === sectionIds.length &&
        sectionIds.every((id) => known.has(id));
      if (!matches) {
        throw new BadRequestException(
          'Section order must include every section once',
        );
      }
      const byId = new Map(sections.map((section) => [section.id, section]));
      const ordered = sectionIds.map((id, index) => {
        const section = byId.get(id);
        if (!section) {
          throw new BadRequestException(
            'Section order must include every section once',
          );
        }
        section.position = index;
        return section;
      });
      if (ordered.length > 0) {
        await manager.getRepository(ChannelSection).save(ordered);
      }
    });
  }

  async renameSection(
    userId: string,
    sectionId: string,
    name: string,
  ): Promise<ChannelSection> {
    const section = await this.sections.findOne({ where: { id: sectionId } });
    if (!section) {
      throw new NotFoundException('Section not found');
    }
    await this.guilds.assertPermission(
      userId,
      section.guildId,
      Permission.MANAGE_CHANNELS,
    );
    section.name = name;
    return this.sections.save(section);
  }

  async deleteSection(userId: string, sectionId: string): Promise<void> {
    const section = await this.sections.findOne({ where: { id: sectionId } });
    if (!section) {
      throw new NotFoundException('Section not found');
    }
    await this.guilds.assertPermission(
      userId,
      section.guildId,
      Permission.MANAGE_CHANNELS,
    );
    await this.dataSource.transaction(async (manager) => {
      const grouped = await manager.getRepository(Channel).find({
        where: { sectionId: section.id },
        order: { position: 'ASC', id: 'ASC' },
      });
      let position = await this.nextChannelPosition(
        section.guildId,
        null,
        manager,
      );
      for (const channel of grouped) {
        channel.sectionId = null;
        channel.position = position;
        position += 1;
      }
      if (grouped.length > 0) {
        await manager.getRepository(Channel).save(grouped);
      }
      await manager.getRepository(ChannelSection).delete({ id: section.id });
    });
  }

  private async requireChannel(channelId: string): Promise<Channel> {
    const channel = await this.channels.findOne({ where: { id: channelId } });
    if (!channel) {
      throw new NotFoundException('Channel not found');
    }
    return channel;
  }

  private async requireSection(
    guildId: string,
    sectionId: string,
  ): Promise<ChannelSection> {
    const section = await this.sections.findOne({
      where: { id: sectionId, guildId },
    });
    if (!section) {
      throw new NotFoundException('Section not found');
    }
    return section;
  }

  private async channelsInGuild(
    manager: EntityManager,
    guildId: string,
    ids: string[],
  ): Promise<Map<string, Channel>> {
    if (ids.length === 0) {
      return new Map();
    }
    const found = await manager.getRepository(Channel).find({
      where: { guildId, id: In(ids) },
    });
    if (found.length !== ids.length) {
      throw new NotFoundException('Channel not found');
    }
    return new Map(found.map((channel) => [channel.id, channel]));
  }

  private async nextChannelPosition(
    guildId: string,
    sectionId: string | null,
    manager?: EntityManager,
  ): Promise<number> {
    const repository = (manager ?? this.dataSource.manager).getRepository(
      Channel,
    );
    const row = await repository.findOne({
      where: { guildId, sectionId: sectionId === null ? IsNull() : sectionId },
      order: { position: 'DESC' },
    });
    return row ? row.position + 1 : 0;
  }

  private async nextSectionPosition(
    manager: EntityManager,
    guildId: string,
  ): Promise<number> {
    const row = await manager.getRepository(ChannelSection).findOne({
      where: { guildId },
      order: { position: 'DESC' },
    });
    return row ? row.position + 1 : 0;
  }
}
