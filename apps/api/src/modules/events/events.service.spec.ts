import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Channel } from '../channels/channel.entity';
import { EVERYONE_PERMISSIONS, Permission } from '../guilds/permissions';
import { Message } from '../messages/message.entity';
import { User } from '../users/user.entity';
import { EventParticipant } from './event-participant.entity';
import { GuildEvent } from './event.entity';
import { JoinOutcome, LeaveOutcome } from './events.repository';
import { EventsService } from './events.service';

const NOW = new Date('2026-12-11T12:00:00.000Z');
const LATER = '2026-12-12T20:00:00.000Z';

const channel: Channel = {
  id: 'channel-1',
  guildId: 'guild-1',
  sectionId: null,
  name: 'raids',
  type: 'text',
  emoji: '⚔️',
  gameTag: null,
  position: 0,
  createdAt: NOW,
  updatedAt: NOW,
};

function user(id: string): User {
  return {
    id,
    username: id,
    email: `${id}@example.com`,
    displayName: id.toUpperCase(),
    avatarKey: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function storedEvent(overrides: Partial<GuildEvent> = {}): GuildEvent {
  return {
    id: 'event-1',
    guildId: channel.guildId,
    channelId: channel.id,
    creatorId: 'creator',
    messageId: 'message-1',
    name: 'Raid night',
    description: 'Bring potions',
    startsAt: new Date(LATER),
    durationMinutes: 120,
    endsAt: new Date(new Date(LATER).getTime() + 120 * 60_000),
    maxSlots: 5,
    createdAt: NOW,
    ...overrides,
  };
}

function storedMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: 'message-1',
    channelId: channel.id,
    authorId: 'creator',
    clientMessageId: null,
    kind: 'user',
    parts: [],
    createdAt: NOW,
    editedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

type Setup = {
  granted?: number | null;
  event?: GuildEvent | null;
  participants?: EventParticipant[];
  join?: JoinOutcome;
  leave?: LeaveOutcome;
  existingMessage?: Message | null;
  eventByMessage?: GuildEvent | null;
};

function setup({
  granted = EVERYONE_PERMISSIONS,
  event = storedEvent(),
  participants = [{ eventId: 'event-1', userId: 'creator', joinedAt: NOW }],
  join = 'joined',
  leave = 'left',
  existingMessage = null,
  eventByMessage = null,
}: Setup = {}) {
  const manager = { marker: 'manager' };
  const access = { requireTextChannel: jest.fn().mockResolvedValue(channel) };
  const guilds = { permissionsFor: jest.fn().mockResolvedValue(granted) };
  const users = {
    findByIds: jest.fn((ids: string[]) => Promise.resolve(ids.map(user))),
  };
  const images = { sign: jest.fn().mockResolvedValue(null) };
  const messages = {
    findByClientId: jest.fn().mockResolvedValue(existingMessage),
    createEventMessage: jest
      .fn()
      .mockImplementation(
        (_manager: unknown, input: { parts?: unknown; part: unknown }) =>
          Promise.resolve(storedMessage({ parts: [input.part as never] })),
      ),
    removeEventMessage: jest
      .fn()
      .mockResolvedValue(storedMessage({ deletedAt: NOW })),
    toResponse: jest.fn((message: Message) =>
      Promise.resolve({ id: message.id, channelId: message.channelId }),
    ),
    announceCreated: jest.fn(),
    announceDeleted: jest.fn(),
  };
  const repository = {
    transaction: jest.fn((work: (m: unknown) => Promise<unknown>) =>
      work(manager),
    ),
    insertWith: jest
      .fn()
      .mockImplementation((_manager: unknown, input: Partial<GuildEvent>) =>
        Promise.resolve(storedEvent({ ...input, messageId: null })),
      ),
    linkMessageWith: jest
      .fn()
      .mockImplementation(
        (_manager: unknown, saved: GuildEvent, messageId: string) =>
          Promise.resolve(storedEvent({ id: saved.id, messageId })),
      ),
    deleteWith: jest.fn().mockResolvedValue(undefined),
    findById: jest.fn().mockResolvedValue(event),
    findByMessageId: jest.fn().mockResolvedValue(eventByMessage),
    upcoming: jest.fn().mockResolvedValue(event ? [event] : []),
    participantsOf: jest.fn().mockResolvedValue(participants),
    join: jest.fn().mockResolvedValue(join),
    leave: jest.fn().mockResolvedValue(leave),
  };
  const broadcaster = {
    created: jest.fn(),
    updated: jest.fn(),
    deleted: jest.fn(),
  };
  const service = new EventsService(
    access as never,
    guilds as never,
    users as never,
    images as never,
    messages as never,
    repository as never,
    broadcaster as never,
  );
  return { service, messages, repository, broadcaster, manager };
}

const input = {
  name: '  Raid night  ',
  description: ' Bring potions ',
  startsAt: LATER,
  durationMinutes: 120,
  maxSlots: 5,
};

describe('EventsService.create', () => {
  it('saves the event, its creator and its message in one transaction', async () => {
    const { service, messages, repository, broadcaster, manager } = setup();
    const result = await service.create('creator', channel.id, input, NOW);

    expect(result.created).toBe(true);
    expect(repository.transaction).toHaveBeenCalledTimes(1);
    expect(repository.insertWith).toHaveBeenCalledWith(manager, {
      guildId: channel.guildId,
      channelId: channel.id,
      creatorId: 'creator',
      name: 'Raid night',
      description: 'Bring potions',
      startsAt: new Date(LATER),
      durationMinutes: 120,
      endsAt: new Date('2026-12-12T22:00:00.000Z'),
      maxSlots: 5,
    });
    expect(messages.createEventMessage).toHaveBeenCalledWith(manager, {
      channelId: channel.id,
      authorId: 'creator',
      clientMessageId: null,
      part: {
        type: 'event',
        eventId: 'event-1',
        name: 'Raid night',
        description: 'Bring potions',
        startsAt: LATER,
        durationMinutes: 120,
        maxSlots: 5,
      },
    });
    expect(result.body.event).toMatchObject({
      id: 'event-1',
      messageId: 'message-1',
      endsAt: '2026-12-12T22:00:00.000Z',
      creator: { id: 'creator', displayName: 'CREATOR' },
      participants: [{ id: 'creator' }],
    });
    expect(messages.announceCreated).toHaveBeenCalledTimes(1);
    expect(broadcaster.created).toHaveBeenCalledWith(result.body.event);
  });

  it('hides the channel from non-members', async () => {
    const { service } = setup({ granted: null });
    await expect(
      service.create('outsider', channel.id, input, NOW),
    ).rejects.toThrow(NotFoundException);
  });

  it('requires permission to send messages', async () => {
    const { service, repository } = setup({
      granted: Permission.VIEW_CHANNEL,
    });
    await expect(
      service.create('reader', channel.id, input, NOW),
    ).rejects.toThrow(ForbiddenException);
    expect(repository.transaction).not.toHaveBeenCalled();
  });

  it('rejects a start in the past or more than a year ahead', async () => {
    const { service, repository } = setup();
    await expect(
      service.create(
        'creator',
        channel.id,
        { ...input, startsAt: '2026-12-11T11:59:00.000Z' },
        NOW,
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.create(
        'creator',
        channel.id,
        { ...input, startsAt: '2028-01-01T00:00:00.000Z' },
        NOW,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(repository.transaction).not.toHaveBeenCalled();
  });

  it('replays a retried clientMessageId without saving twice', async () => {
    const existing = storedMessage({ clientMessageId: 'client-1' });
    const { service, repository, broadcaster } = setup({
      existingMessage: existing,
      eventByMessage: storedEvent(),
    });
    const result = await service.create(
      'creator',
      channel.id,
      { ...input, clientMessageId: 'client-1' },
      NOW,
    );
    expect(result.created).toBe(false);
    expect(result.body.event.id).toBe('event-1');
    expect(repository.transaction).not.toHaveBeenCalled();
    expect(broadcaster.created).not.toHaveBeenCalled();
  });

  it('rejects a clientMessageId used for a plain message', async () => {
    const { service } = setup({
      existingMessage: storedMessage({ clientMessageId: 'client-1' }),
      eventByMessage: null,
    });
    await expect(
      service.create(
        'creator',
        channel.id,
        { ...input, clientMessageId: 'client-1' },
        NOW,
      ),
    ).rejects.toThrow(ConflictException);
  });
});

describe('EventsService participation', () => {
  it('announces a join to the guild', async () => {
    const { service, repository, broadcaster } = setup();
    await service.join('member', 'event-1', NOW);
    expect(repository.join).toHaveBeenCalledWith('event-1', 'member', NOW);
    expect(broadcaster.updated).toHaveBeenCalledTimes(1);
  });

  it('treats a second join as a no-op', async () => {
    const { service, broadcaster } = setup({ join: 'already' });
    await expect(service.join('member', 'event-1', NOW)).resolves.toMatchObject(
      { id: 'event-1' },
    );
    expect(broadcaster.updated).not.toHaveBeenCalled();
  });

  it.each([
    ['full', 'Event is full'],
    ['ended', 'Event has ended'],
  ] as const)('refuses to join when the event is %s', async (outcome, text) => {
    const { service, broadcaster } = setup({ join: outcome });
    await expect(service.join('member', 'event-1', NOW)).rejects.toThrow(text);
    expect(broadcaster.updated).not.toHaveBeenCalled();
  });

  it('announces a leave and ignores leaving twice', async () => {
    const left = setup({ leave: 'left' });
    await left.service.leave('member', 'event-1', NOW);
    expect(left.broadcaster.updated).toHaveBeenCalledTimes(1);

    const absent = setup({ leave: 'absent' });
    await absent.service.leave('member', 'event-1', NOW);
    expect(absent.broadcaster.updated).not.toHaveBeenCalled();
  });

  it('refuses to leave an event that has ended', async () => {
    const { service } = setup({ leave: 'ended' });
    await expect(service.leave('member', 'event-1', NOW)).rejects.toThrow(
      ConflictException,
    );
  });

  it('hides events from non-members', async () => {
    const { service, repository } = setup({ granted: null });
    await expect(service.join('outsider', 'event-1', NOW)).rejects.toThrow(
      NotFoundException,
    );
    expect(repository.join).not.toHaveBeenCalled();
  });

  it('reports a missing event', async () => {
    const { service } = setup({ event: null });
    await expect(service.get('member', 'event-1')).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('EventsService.remove', () => {
  it.each([
    ['its creator', 'creator', EVERYONE_PERMISSIONS],
    [
      'a guild manager',
      'manager',
      Permission.VIEW_CHANNEL | Permission.MANAGE_GUILD,
    ],
    ['an administrator', 'admin', Permission.ADMINISTRATOR],
  ])(
    'lets %s remove the event and its message',
    async (_who, actor, granted) => {
      const { service, repository, messages, broadcaster, manager } = setup({
        granted,
      });
      await service.remove(actor, 'event-1');
      expect(repository.deleteWith).toHaveBeenCalledWith(manager, 'event-1');
      expect(messages.removeEventMessage).toHaveBeenCalledWith(
        manager,
        'message-1',
      );
      expect(messages.announceDeleted).toHaveBeenCalledTimes(1);
      expect(broadcaster.deleted).toHaveBeenCalledWith({
        id: 'event-1',
        guildId: channel.guildId,
        channelId: channel.id,
      });
    },
  );

  it('forbids other members', async () => {
    const { service, repository } = setup();
    await expect(service.remove('member', 'event-1')).rejects.toThrow(
      ForbiddenException,
    );
    expect(repository.deleteWith).not.toHaveBeenCalled();
  });

  it('hides the event from non-members', async () => {
    const { service } = setup({ granted: null });
    await expect(service.remove('outsider', 'event-1')).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('EventsService.listUpcoming', () => {
  it('lists events with their participants for members', async () => {
    const { service, repository } = setup({
      participants: [
        { eventId: 'event-1', userId: 'creator', joinedAt: NOW },
        { eventId: 'event-1', userId: 'member', joinedAt: NOW },
      ],
    });
    const list = await service.listUpcoming('member', 'guild-1', NOW);
    expect(repository.upcoming).toHaveBeenCalledWith('guild-1', NOW);
    expect(list).toHaveLength(1);
    expect(list[0].participants.map((p) => p.id)).toEqual([
      'creator',
      'member',
    ]);
  });

  it('rejects non-members and members who cannot view channels', async () => {
    await expect(
      setup({ granted: null }).service.listUpcoming('x', 'guild-1', NOW),
    ).rejects.toThrow(NotFoundException);
    await expect(
      setup({ granted: Permission.SEND_MESSAGES }).service.listUpcoming(
        'x',
        'guild-1',
        NOW,
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
