import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Channel } from '../channels/channel.entity';
import { Permission } from '../guilds/permissions';
import { User } from '../users/user.entity';
import { Message } from './message.entity';
import { MessagesService } from './messages.service';

describe('MessagesService.typingAuthor', () => {
  const channel: Channel = {
    id: 'channel-1',
    guildId: 'guild-1',
    sectionId: null,
    name: 'lobby',
    type: 'text',
    emoji: '#',
    gameTag: null,
    position: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const user: User = {
    id: 'user-1',
    username: 'ada',
    email: 'ada@example.com',
    displayName: 'Ada',
    avatarKey: 'avatars/ada.png',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  function serviceFor(granted: number | null, users: User[] = [user]) {
    const access = {
      requireTextChannel: jest.fn().mockResolvedValue(channel),
    };
    const guilds = {
      permissionsFor: jest.fn().mockResolvedValue(granted),
    };
    const usersService = {
      findByIds: jest.fn().mockResolvedValue(users),
    };
    const images = {
      sign: jest.fn((key: string | null) =>
        Promise.resolve(key ? `https://cdn.test/${key}` : null),
      ),
    };
    return new MessagesService(
      access as never,
      guilds as never,
      usersService as never,
      images as never,
      {} as never,
      {} as never,
    );
  }

  it('hides the channel from non-members', async () => {
    const service = serviceFor(null);
    await expect(service.typingAuthor(user.id, channel.id)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects members who cannot view the channel', async () => {
    const service = serviceFor(Permission.SEND_MESSAGES);
    await expect(service.typingAuthor(user.id, channel.id)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects members who cannot send messages', async () => {
    const service = serviceFor(Permission.VIEW_CHANNEL);
    await expect(service.typingAuthor(user.id, channel.id)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('returns the author profile with a signed avatar', async () => {
    const service = serviceFor(
      Permission.VIEW_CHANNEL | Permission.SEND_MESSAGES,
    );
    await expect(service.typingAuthor(user.id, channel.id)).resolves.toEqual({
      id: user.id,
      username: 'ada',
      displayName: 'Ada',
      avatarUrl: 'https://cdn.test/avatars/ada.png',
    });
  });

  it('fails when the user record is gone', async () => {
    const service = serviceFor(
      Permission.VIEW_CHANNEL | Permission.SEND_MESSAGES,
      [],
    );
    await expect(service.typingAuthor(user.id, channel.id)).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('MessagesService on event messages', () => {
  const channel: Channel = {
    id: 'channel-1',
    guildId: 'guild-1',
    sectionId: null,
    name: 'lobby',
    type: 'text',
    emoji: '#',
    gameTag: null,
    position: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  function eventMessage(): Message {
    return {
      id: 'message-1',
      channelId: channel.id,
      authorId: 'user-1',
      clientMessageId: null,
      kind: 'user',
      parts: [
        {
          type: 'event',
          eventId: 'event-1',
          name: 'Raid night',
          description: '',
          startsAt: '2027-01-01T20:00:00.000Z',
          durationMinutes: 60,
          maxSlots: 5,
        },
      ],
      createdAt: new Date(),
      editedAt: null,
      deletedAt: null,
    };
  }

  function serviceFor(granted: number) {
    const repository = {
      findById: jest.fn().mockResolvedValue(eventMessage()),
      save: jest.fn(),
    };
    const service = new MessagesService(
      { requireTextChannel: jest.fn().mockResolvedValue(channel) } as never,
      { permissionsFor: jest.fn().mockResolvedValue(granted) } as never,
      {} as never,
      {} as never,
      repository as never,
      {} as never,
    );
    return { service, repository };
  }

  it('refuses to edit an event message', async () => {
    const { service, repository } = serviceFor(
      Permission.VIEW_CHANNEL | Permission.SEND_MESSAGES,
    );
    await expect(
      service.update('user-1', 'message-1', [{ type: 'text', text: 'x' }]),
    ).rejects.toThrow(ConflictException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('sends removal of an event message through the event', async () => {
    const { service, repository } = serviceFor(Permission.ADMINISTRATOR);
    await expect(service.remove('user-1', 'message-1')).rejects.toThrow(
      'Remove the event instead',
    );
    expect(repository.save).not.toHaveBeenCalled();
  });
});
