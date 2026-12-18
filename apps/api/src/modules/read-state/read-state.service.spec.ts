import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Channel } from '../channels/channel.entity';
import { EVERYONE_PERMISSIONS, Permission } from '../guilds/permissions';
import { ReadStateService } from './read-state.service';

describe('ReadStateService', () => {
  const channel: Channel = {
    id: 'channel-1',
    guildId: 'guild-1',
    sectionId: null,
    name: 'general',
    type: 'text',
    emoji: '#',
    gameTag: null,
    position: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const MESSAGE_ID = 'A1B2C3D4-0000-4000-8000-000000000001';

  function setup(granted: number | null = EVERYONE_PERMISSIONS) {
    const access = {
      requireTextChannel: jest.fn().mockResolvedValue(channel),
    };
    const guilds = {
      permissionsFor: jest.fn().mockResolvedValue(granted),
    };
    const markers = {
      forGuild: jest.fn().mockResolvedValue([]),
      advanceWith: jest.fn().mockResolvedValue(null),
      advanceToMessage: jest.fn().mockResolvedValue(null),
      messageInChannel: jest.fn().mockResolvedValue(true),
    };
    const broadcaster = { read: jest.fn(), activity: jest.fn() };
    const service = new ReadStateService(
      access as never,
      guilds as never,
      markers as never,
      broadcaster as never,
    );
    return { service, markers, broadcaster };
  }

  it('lists each text channel with its newest message and read position', async () => {
    const { service, markers } = setup();
    markers.forGuild.mockResolvedValue([
      {
        channelId: 'channel-1',
        lastMessageId: 'm-2',
        lastMessageAt: new Date('2026-12-01T10:00:00.123Z'),
        lastReadAt: new Date('2026-12-01T09:00:00.000Z'),
        lastReadMessageId: 'm-1',
      },
      {
        channelId: 'channel-2',
        lastMessageId: null,
        lastMessageAt: null,
        lastReadAt: new Date('2026-11-01T00:00:00.000Z'),
        lastReadMessageId: null,
      },
    ]);

    await expect(service.forGuild('ada', 'guild-1')).resolves.toEqual({
      channels: [
        {
          channelId: 'channel-1',
          lastMessageId: 'm-2',
          lastMessageAt: '2026-12-01T10:00:00.123Z',
          lastReadAt: '2026-12-01T09:00:00.000Z',
          lastReadMessageId: 'm-1',
        },
        {
          channelId: 'channel-2',
          lastMessageId: null,
          lastMessageAt: null,
          lastReadAt: '2026-11-01T00:00:00.000Z',
          lastReadMessageId: null,
        },
      ],
    });
    expect(markers.forGuild).toHaveBeenCalledWith('ada', 'guild-1');
  });

  it('hides the guild from non-members and refuses members without view', async () => {
    await expect(setup(null).service.forGuild('x', 'guild-1')).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      setup(Permission.SEND_MESSAGES).service.forGuild('x', 'guild-1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('moves the marker and tells the user’s other sockets', async () => {
    const { service, markers, broadcaster } = setup();
    markers.advanceToMessage.mockResolvedValue({
      lastReadAt: new Date('2026-12-01T10:00:00.123Z'),
      lastReadMessageId: MESSAGE_ID.toLowerCase(),
    });

    await service.markRead('ada', channel.id, MESSAGE_ID);

    expect(markers.advanceToMessage).toHaveBeenCalledWith(
      'ada',
      channel.id,
      MESSAGE_ID.toLowerCase(),
    );
    expect(broadcaster.read).toHaveBeenCalledWith('ada', {
      guildId: channel.guildId,
      channelId: channel.id,
      lastReadAt: '2026-12-01T10:00:00.123Z',
      lastReadMessageId: MESSAGE_ID.toLowerCase(),
    });
  });

  it('stays quiet when the marker is already past the message', async () => {
    const { service, broadcaster } = setup();
    await service.markRead('ada', channel.id, MESSAGE_ID);
    expect(broadcaster.read).not.toHaveBeenCalled();
  });

  it('rejects a message from another channel', async () => {
    const { service, markers, broadcaster } = setup();
    markers.messageInChannel.mockResolvedValue(false);
    await expect(
      service.markRead('ada', channel.id, MESSAGE_ID),
    ).rejects.toThrow(NotFoundException);
    expect(broadcaster.read).not.toHaveBeenCalled();
  });

  it('checks access before touching markers', async () => {
    const outsider = setup(null);
    await expect(
      outsider.service.markRead('x', channel.id, MESSAGE_ID),
    ).rejects.toThrow('Channel not found');
    expect(outsider.markers.advanceToMessage).not.toHaveBeenCalled();
  });
});
