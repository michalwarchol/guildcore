import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Permission } from '../guilds/permissions';
import type { MessageMention } from './message-mention.entity';
import { MentionsService, type MentionSource } from './mentions.service';

const ADA = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const CY = '33333333-3333-4333-8333-333333333333';
const AUTHOR = '44444444-4444-4444-8444-444444444444';
const channel = { id: 'channel-1', guildId: 'guild-1' };
const manager = { marker: 'transaction' } as never;

function message(text: string, overrides: Partial<MentionSource> = {}) {
  return {
    id: 'message-1',
    channelId: channel.id,
    authorId: AUTHOR,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
    parts: [{ type: 'text', text }],
    ...overrides,
  };
}

function row(userId: string, readAt: Date | null = null): MessageMention {
  return {
    messageId: 'message-1',
    userId,
    channelId: channel.id,
    guildId: channel.guildId,
    messageCreatedAt: new Date('2026-01-01T00:00:00.000Z'),
    readAt,
  };
}

function setup(options: {
  members?: string[];
  existing?: MessageMention[];
  granted?: number | null;
}) {
  const guilds = {
    membersWith: jest.fn((_guild: string, ids: string[]) =>
      Promise.resolve(
        ids.filter((id) => (options.members ?? [ADA, BOB, CY]).includes(id)),
      ),
    ),
    permissionsFor: jest
      .fn()
      .mockResolvedValue(
        options.granted === undefined
          ? Permission.VIEW_CHANNEL
          : options.granted,
      ),
  };
  const repository = {
    forMessageWith: jest.fn().mockResolvedValue(options.existing ?? []),
    insertWith: jest.fn().mockResolvedValue(undefined),
    deleteWith: jest.fn().mockResolvedValue(undefined),
    unreadInChannel: jest.fn().mockResolvedValue([]),
    unreadInGuild: jest.fn().mockResolvedValue([]),
    markRead: jest.fn().mockResolvedValue([]),
  };
  const broadcaster = { count: jest.fn() };
  const service = new MentionsService(
    guilds as never,
    repository as never,
    broadcaster as never,
  );
  return { service, guilds, repository, broadcaster };
}

describe('MentionsService.syncWith', () => {
  it('records new mentions of members as unread', async () => {
    const { service, repository, guilds } = setup({});

    const changed = await service.syncWith(
      manager,
      message(`hey <@${ADA}> and <@${BOB}>`),
      channel,
    );

    expect(guilds.membersWith).toHaveBeenCalledWith(
      'guild-1',
      [ADA, BOB],
      Permission.VIEW_CHANNEL,
      manager,
    );
    expect(repository.insertWith).toHaveBeenCalledWith(manager, [
      expect.objectContaining({ userId: ADA, messageId: 'message-1' }),
      expect.objectContaining({ userId: BOB, guildId: 'guild-1' }),
    ]);
    expect(changed).toEqual([ADA, BOB]);
  });

  it('ignores the author mentioning themselves', async () => {
    const { service, repository } = setup({});

    const changed = await service.syncWith(
      manager,
      message(`note to self <@${AUTHOR}>`),
      channel,
    );

    expect(repository.insertWith).toHaveBeenCalledWith(manager, []);
    expect(changed).toEqual([]);
  });

  it('drops users who are not members who can view the channel', async () => {
    const { service, repository } = setup({ members: [ADA] });

    const changed = await service.syncWith(
      manager,
      message(`<@${ADA}> <@${BOB}>`),
      channel,
    );

    expect(repository.insertWith).toHaveBeenCalledWith(manager, [
      expect.objectContaining({ userId: ADA }),
    ]);
    expect(changed).toEqual([ADA]);
  });

  it('keeps read state on edit and only reports counts that change', async () => {
    const readAt = new Date();
    const { service, repository } = setup({
      existing: [row(ADA, readAt), row(BOB), row(CY, readAt)],
    });

    // Ada stays (read), Bob goes (unread), Cy goes (read), and nobody new.
    const changed = await service.syncWith(
      manager,
      message(`still <@${ADA}>`),
      channel,
    );

    expect(repository.insertWith).toHaveBeenCalledWith(manager, []);
    expect(repository.deleteWith).toHaveBeenCalledWith(manager, 'message-1', [
      BOB,
      CY,
    ]);
    expect(changed).toEqual([BOB]);
  });

  it('removes every mention of a deleted message', async () => {
    const { service, repository } = setup({ existing: [row(ADA)] });

    const changed = await service.syncWith(
      manager,
      message('', { deletedAt: new Date(), parts: [] }),
      channel,
    );

    expect(repository.deleteWith).toHaveBeenCalledWith(manager, 'message-1', [
      ADA,
    ]);
    expect(changed).toEqual([ADA]);
  });
});

describe('MentionsService.publishCounts', () => {
  it('sends each user their current count, zero when nothing is unread', async () => {
    const { service, repository, broadcaster } = setup({});
    repository.unreadInChannel.mockResolvedValue([
      { userId: ADA, channelId: 'channel-1', count: 2, oldestMessageId: 'm-1' },
    ]);

    await service.publishCounts([ADA, BOB, ADA], channel);

    expect(repository.unreadInChannel).toHaveBeenCalledWith(
      [ADA, BOB],
      'channel-1',
    );
    expect(broadcaster.count).toHaveBeenCalledWith(ADA, {
      guildId: 'guild-1',
      channelId: 'channel-1',
      count: 2,
      oldestMessageId: 'm-1',
    });
    expect(broadcaster.count).toHaveBeenCalledWith(BOB, {
      guildId: 'guild-1',
      channelId: 'channel-1',
      count: 0,
      oldestMessageId: null,
    });
  });

  it('does not throw when counting fails', async () => {
    const { service, repository, broadcaster } = setup({});
    repository.unreadInChannel.mockRejectedValue(new Error('db down'));

    await expect(service.publishCounts([ADA], channel)).resolves.toBe(
      undefined,
    );
    expect(broadcaster.count).not.toHaveBeenCalled();
  });
});

describe('MentionsService reads', () => {
  it('hides the guild from non-members', async () => {
    const { service } = setup({ granted: null });
    await expect(service.unreadForGuild(ADA, 'guild-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('needs View Channel', async () => {
    const { service } = setup({ granted: Permission.SEND_MESSAGES });
    await expect(service.unreadForGuild(ADA, 'guild-1')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('marks read and publishes each touched channel', async () => {
    const { service, repository, broadcaster } = setup({});
    repository.markRead.mockResolvedValue([
      { guildId: 'guild-1', channelId: 'channel-1' },
    ]);

    await service.markRead(ADA, ['M-1', 'm-1']);

    expect(repository.markRead).toHaveBeenCalledWith(ADA, ['m-1']);
    expect(broadcaster.count).toHaveBeenCalledWith(
      ADA,
      expect.objectContaining({ channelId: 'channel-1', count: 0 }),
    );
  });
});
