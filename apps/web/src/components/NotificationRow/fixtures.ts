import type {
  EventUpdatedNotification,
  GuildJoinedNotification,
  RoleChangedNotification,
} from '../../api/notifications';

/** Sample entries for stories and tests. */
export const joinedNotification: GuildJoinedNotification = {
  id: 'joined',
  type: 'guild_joined',
  createdAt: '2026-12-14T18:00:00.000Z',
  read: false,
  guildId: 'ashen',
  channelId: null,
  messageId: null,
  eventId: null,
  actorId: null,
  data: { guildName: 'Ashen Keep' },
};

export const promotedNotification: RoleChangedNotification = {
  id: 'promoted',
  type: 'role_changed',
  createdAt: '2026-12-15T09:30:00.000Z',
  read: false,
  guildId: 'ashen',
  channelId: null,
  messageId: null,
  eventId: null,
  actorId: 'mina',
  data: {
    guildName: 'Ashen Keep',
    actorName: 'Mina Cole',
    fromTier: 'member',
    toTier: 'moderator',
  },
};

export const eventUpdatedNotification: EventUpdatedNotification = {
  id: 'event',
  type: 'event_updated',
  createdAt: '2026-12-16T12:15:00.000Z',
  read: false,
  guildId: 'north',
  channelId: 'raids',
  messageId: 'message-1',
  eventId: 'event-1',
  actorId: 'rowan',
  data: {
    guildName: 'Northwatch',
    channelName: 'raids',
    eventName: 'Raid night',
    actorName: 'Rowan Ash',
  },
};
