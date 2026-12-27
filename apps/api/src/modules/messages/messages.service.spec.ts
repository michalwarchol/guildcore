import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Channel } from '../channels/channel.entity';
import { Permission } from '../guilds/permissions';
import { User } from '../users/user.entity';
import { MAX_PINNED_MESSAGES, Message } from './message.entity';
import { encodeMessageCursor } from './message-cursor';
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
    primaryGuildId: null,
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
      pinnedAt: null,
      pinnedById: null,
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
      {} as never,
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

describe('MessagesService pins and history windows', () => {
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
  const CAN_SEND = Permission.VIEW_CHANNEL | Permission.SEND_MESSAGES;

  function stored(
    id: string,
    minute: number,
    overrides: Partial<Message> = {},
  ): Message {
    return {
      id,
      channelId: channel.id,
      authorId: 'author',
      clientMessageId: null,
      kind: 'user',
      parts: [{ type: 'text', text: id }],
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
      editedAt: null,
      deletedAt: null,
      pinnedAt: null,
      pinnedById: null,
      ...overrides,
    };
  }

  function setup(granted: number, message: Message = stored('m-1', 1)) {
    const manager = { marker: 'transaction' };
    const repository = {
      findById: jest.fn().mockResolvedValue(message),
      save: jest.fn(
        async (
          saved: Message,
          after?: (manager: unknown, message: Message) => Promise<void>,
        ) => {
          await after?.(manager, saved);
          return saved;
        },
      ),
      insert: jest.fn(
        async (
          input: Partial<Message>,
          after?: (manager: unknown, message: Message) => Promise<void>,
        ) => {
          const inserted = stored('m-new', 9, input);
          await after?.(manager, inserted);
          return { message: inserted, created: true };
        },
      ),
      findByClientId: jest.fn().mockResolvedValue(null),
      pin: jest.fn(),
      pins: jest.fn().mockResolvedValue([]),
      history: jest.fn().mockResolvedValue([]),
      newer: jest.fn().mockResolvedValue([]),
    };
    const broadcaster = {
      created: jest.fn(),
      updated: jest.fn(),
      deleted: jest.fn(),
    };
    const mentions = {
      syncWith: jest.fn().mockResolvedValue(['mentioned']),
      publishCounts: jest.fn().mockResolvedValue(undefined),
    };
    const users = {
      findByIds: jest.fn((ids: string[]) =>
        Promise.resolve(
          ids.map((id) => ({
            id,
            username: id,
            displayName: id.toUpperCase(),
            avatarKey: null,
          })),
        ),
      ),
    };
    const images = {
      sign: jest.fn(() => Promise.resolve(null)),
      discardMany: jest.fn(() => Promise.resolve([])),
    };
    const service = new MessagesService(
      { requireTextChannel: jest.fn().mockResolvedValue(channel) } as never,
      { permissionsFor: jest.fn().mockResolvedValue(granted) } as never,
      users as never,
      images as never,
      repository as never,
      broadcaster as never,
      mentions as never,
      {} as never,
    );
    return { service, repository, broadcaster, mentions, manager };
  }

  it('pins a message, names who pinned it, and broadcasts the change', async () => {
    const message = stored('m-1', 1);
    const { service, repository, broadcaster } = setup(CAN_SEND, message);
    const pinnedAt = new Date('2026-02-01T00:00:00.000Z');
    repository.pin.mockResolvedValue({
      status: 'pinned',
      changed: true,
      message: stored('m-1', 1, { pinnedAt, pinnedById: 'pinner' }),
    });

    const response = await service.pin('pinner', 'm-1');

    expect(repository.pin).toHaveBeenCalledWith('m-1', 'pinner');
    expect(response).toMatchObject({
      id: 'm-1',
      pinnedAt: pinnedAt.toISOString(),
      pinnedBy: { id: 'pinner', displayName: 'PINNER' },
      editedAt: null,
    });
    expect(broadcaster.updated).toHaveBeenCalledWith(response);
  });

  it('does not broadcast pinning a message that is already pinned', async () => {
    const message = stored('m-1', 1, {
      pinnedAt: new Date(),
      pinnedById: 'someone',
    });
    const { service, repository, broadcaster } = setup(CAN_SEND, message);
    repository.pin.mockResolvedValue({
      status: 'pinned',
      changed: false,
      message,
    });

    await service.pin('pinner', 'm-1');

    expect(broadcaster.updated).not.toHaveBeenCalled();
  });

  it('refuses to pin in a full channel', async () => {
    const { service, repository, broadcaster } = setup(CAN_SEND);
    repository.pin.mockResolvedValue({ status: 'full' });

    await expect(service.pin('pinner', 'm-1')).rejects.toThrow(
      `This channel already has ${MAX_PINNED_MESSAGES} pinned messages`,
    );
    expect(broadcaster.updated).not.toHaveBeenCalled();
  });

  it('refuses to pin or unpin a deleted message', async () => {
    const { service, repository } = setup(
      CAN_SEND,
      stored('m-1', 1, { deletedAt: new Date(), parts: [] }),
    );

    await expect(service.pin('pinner', 'm-1')).rejects.toThrow(
      ConflictException,
    );
    await expect(service.unpin('pinner', 'm-1')).rejects.toThrow(
      ConflictException,
    );
    expect(repository.pin).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('needs Send Messages to pin or unpin', async () => {
    const { service, repository } = setup(Permission.VIEW_CHANNEL);

    await expect(service.pin('pinner', 'm-1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.unpin('pinner', 'm-1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(repository.pin).not.toHaveBeenCalled();
  });

  it('unpins a pinned message and leaves an unpinned one alone', async () => {
    const pinned = stored('m-1', 1, {
      pinnedAt: new Date(),
      pinnedById: 'someone',
    });
    const { service, repository, broadcaster } = setup(CAN_SEND, pinned);

    const response = await service.unpin('member', 'm-1');
    expect(response).toMatchObject({ pinnedAt: null, pinnedBy: null });
    expect(repository.save).toHaveBeenCalledTimes(1);
    expect(broadcaster.updated).toHaveBeenCalledTimes(1);

    repository.findById.mockResolvedValue(stored('m-2', 2));
    await service.unpin('member', 'm-2');
    expect(repository.save).toHaveBeenCalledTimes(1);
    expect(broadcaster.updated).toHaveBeenCalledTimes(1);
  });

  it('clears the pin when a message is removed', async () => {
    const pinned = stored('m-1', 1, {
      authorId: 'member',
      pinnedAt: new Date(),
      pinnedById: 'someone',
    });
    const { service, repository } = setup(CAN_SEND, pinned);

    await service.remove('member', 'm-1');

    expect(repository.save.mock.calls[0][0]).toMatchObject({
      pinnedAt: null,
      pinnedById: null,
    });
  });

  it('lists pinned messages for members who can view the channel', async () => {
    const { service, repository } = setup(Permission.VIEW_CHANNEL);
    repository.pins.mockResolvedValue([
      stored('m-2', 2, { pinnedAt: new Date(), pinnedById: 'b' }),
    ]);

    const result = await service.listPins('member', channel.id);

    expect(repository.pins).toHaveBeenCalledWith(channel.id);
    expect(result.messages.map((message) => message.id)).toEqual(['m-2']);
    expect(result.messages[0].pinnedBy).toMatchObject({ id: 'b' });
  });

  it('centres a window on the target with cursors both ways', async () => {
    const target = stored('m-5', 5);
    const { service, repository } = setup(CAN_SEND, target);
    // limit 4: one older and two newer around the target, plus one extra each.
    repository.history.mockResolvedValue([stored('m-4', 4), stored('m-3', 3)]);
    repository.newer.mockResolvedValue([
      stored('m-6', 6),
      stored('m-7', 7),
      stored('m-8', 8),
    ]);

    const page = await service.list('member', channel.id, {
      around: 'm-5',
      limit: '4',
    });

    const anchor = { createdAt: target.createdAt.toISOString(), id: 'm-5' };
    expect(repository.history).toHaveBeenCalledWith(channel.id, anchor, 2);
    expect(repository.newer).toHaveBeenCalledWith(channel.id, anchor, 3);
    expect(page.messages.map((message) => message.id)).toEqual([
      'm-7',
      'm-6',
      'm-5',
      'm-4',
    ]);
    expect(page.nextCursor).toBe(
      encodeMessageCursor(new Date(Date.UTC(2026, 0, 1, 0, 4)), 'm-4'),
    );
    expect(page.newerCursor).toBe(
      encodeMessageCursor(new Date(Date.UTC(2026, 0, 1, 0, 7)), 'm-7'),
    );
  });

  it('has no cursors when the window holds the whole channel', async () => {
    const { service } = setup(CAN_SEND, stored('m-1', 1));

    const page = await service.list('member', channel.id, { around: 'm-1' });

    expect(page).toMatchObject({ nextCursor: null, newerCursor: null });
    expect(page.messages.map((message) => message.id)).toEqual(['m-1']);
  });

  it('hides a target from another channel', async () => {
    const { service } = setup(
      CAN_SEND,
      stored('m-1', 1, { channelId: 'channel-2' }),
    );

    await expect(
      service.list('member', channel.id, { around: 'm-1' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('pages newer messages newest first', async () => {
    const { service, repository } = setup(CAN_SEND);
    repository.newer.mockResolvedValue([
      stored('m-2', 2),
      stored('m-3', 3),
      stored('m-4', 4),
    ]);
    const after = encodeMessageCursor(
      new Date(Date.UTC(2026, 0, 1, 0, 1)),
      '00000000-0000-4000-8000-000000000001',
    );

    const page = await service.list('member', channel.id, {
      after,
      limit: '2',
    });

    expect(page.messages.map((message) => message.id)).toEqual(['m-3', 'm-2']);
    expect(page.nextCursor).toBeNull();
    expect(page.newerCursor).toBe(
      encodeMessageCursor(new Date(Date.UTC(2026, 0, 1, 0, 3)), 'm-3'),
    );
  });

  it('rejects more than one of cursor, after and around', async () => {
    const { service } = setup(CAN_SEND);
    const cursor = encodeMessageCursor(
      new Date(),
      '00000000-0000-4000-8000-000000000001',
    );

    await expect(
      service.list('member', channel.id, { cursor, around: 'm-1' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.list('member', channel.id, { cursor, after: cursor }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.list('member', channel.id, { after: 'nope' }),
    ).rejects.toThrow('Invalid cursor');
  });
});

describe('MessagesService mentions', () => {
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
  const CAN_SEND = Permission.VIEW_CHANNEL | Permission.SEND_MESSAGES;

  function stored(overrides: Partial<Message> = {}): Message {
    return {
      id: 'm-1',
      channelId: channel.id,
      authorId: 'author',
      clientMessageId: null,
      kind: 'user',
      parts: [{ type: 'text', text: 'hello' }],
      createdAt: new Date(Date.UTC(2026, 0, 1)),
      editedAt: null,
      deletedAt: null,
      pinnedAt: null,
      pinnedById: null,
      ...overrides,
    };
  }

  function setup(message: Message = stored()) {
    const manager = { marker: 'transaction' };
    type After = (manager: unknown, message: Message) => Promise<void>;
    const repository = {
      findById: jest.fn().mockResolvedValue(message),
      findByClientId: jest.fn().mockResolvedValue(null),
      save: jest.fn(async (saved: Message, after?: After) => {
        await after?.(manager, saved);
        return saved;
      }),
      insert: jest.fn(async (input: Partial<Message>, after?: After) => {
        const inserted = stored({ ...input, id: 'm-new' });
        await after?.(manager, inserted);
        return { message: inserted, created: true };
      }),
    };
    const broadcaster = {
      created: jest.fn(),
      updated: jest.fn(),
      deleted: jest.fn(),
    };
    const mentions = {
      syncWith: jest.fn().mockResolvedValue(['ada']),
      publishCounts: jest.fn().mockResolvedValue(undefined),
    };
    const readState = {
      advanceWith: jest.fn().mockResolvedValue(undefined),
      announceActivity: jest.fn(),
    };
    const service = new MessagesService(
      { requireTextChannel: jest.fn().mockResolvedValue(channel) } as never,
      { permissionsFor: jest.fn().mockResolvedValue(CAN_SEND) } as never,
      {
        findByIds: jest.fn().mockResolvedValue([]),
      } as never,
      {
        sign: jest.fn(() => Promise.resolve(null)),
        discardMany: jest.fn(() => Promise.resolve([])),
      } as never,
      repository as never,
      broadcaster as never,
      mentions as never,
      readState as never,
    );
    return { service, repository, broadcaster, mentions, readState, manager };
  }

  it('marks a new message read for its author and announces it to the guild', async () => {
    const { service, readState, broadcaster, manager } = setup();

    await service.create('author', channel.id, {
      parts: [{ type: 'text', text: 'hi' }],
    });

    expect(readState.advanceWith).toHaveBeenCalledWith(
      manager,
      'author',
      expect.objectContaining({ id: 'm-new', channelId: channel.id }),
    );
    expect(readState.announceActivity).toHaveBeenCalledWith({
      guildId: channel.guildId,
      channelId: channel.id,
      messageId: 'm-new',
      createdAt: '2026-01-01T00:00:00.000Z',
      authorId: null,
    });
    expect(broadcaster.created).toHaveBeenCalledTimes(1);
  });

  it('announces nothing for an idempotent replay', async () => {
    const { service, repository, readState } = setup();
    repository.insert.mockResolvedValueOnce({
      message: stored({ id: 'm-old' }),
      created: false,
    });

    await service.create('author', channel.id, {
      clientMessageId: '6f1f7c2a-1d1e-4f0e-9a51-3c1d2b0f6a10',
      parts: [{ type: 'text', text: 'hi' }],
    });

    expect(readState.announceActivity).not.toHaveBeenCalled();
  });

  it('records mentions in the insert transaction and publishes after', async () => {
    const { service, broadcaster, mentions, manager } = setup();

    await service.create('author', channel.id, {
      parts: [{ type: 'text', text: 'hi' }],
    });

    expect(mentions.syncWith).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({ id: 'm-new' }),
      channel,
    );
    expect(mentions.publishCounts).toHaveBeenCalledWith(['ada'], channel);
    expect(broadcaster.created.mock.invocationCallOrder[0]).toBeLessThan(
      mentions.publishCounts.mock.invocationCallOrder[0],
    );
  });

  it('records nothing for an idempotent replay', async () => {
    const { service, repository, mentions } = setup();
    repository.findByClientId.mockResolvedValue(
      stored({ clientMessageId: '00000000-0000-4000-8000-000000000001' }),
    );

    const result = await service.create('author', channel.id, {
      clientMessageId: '00000000-0000-4000-8000-000000000001',
      parts: [{ type: 'text', text: 'hi' }],
    });

    expect(result.created).toBe(false);
    expect(repository.insert).not.toHaveBeenCalled();
    expect(mentions.syncWith).not.toHaveBeenCalled();
    expect(mentions.publishCounts).not.toHaveBeenCalled();
  });

  it('resyncs mentions when the text is edited', async () => {
    const { service, mentions, manager } = setup();

    await service.update('author', 'm-1', [{ type: 'text', text: 'edited' }]);

    expect(mentions.syncWith).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        parts: [{ type: 'text', text: 'edited' }],
      }),
      channel,
    );
    expect(mentions.publishCounts).toHaveBeenCalledWith(['ada'], channel);
  });

  it('drops mentions of a removed message', async () => {
    const { service, mentions } = setup();

    await service.remove('author', 'm-1');

    expect(mentions.syncWith).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ deletedAt: expect.any(Date), parts: [] }),
      channel,
    );
    expect(mentions.publishCounts).toHaveBeenCalledWith(['ada'], channel);
  });
});
