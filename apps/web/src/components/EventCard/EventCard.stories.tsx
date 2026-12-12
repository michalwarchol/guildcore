import type { Meta, StoryObj } from '@storybook/react-vite';
import type { GuildEvent } from '../../api/events';
import type { EventPart, MessageAuthor } from '../../api/messages';
import { EventCard } from './EventCard';

const HOUR = 60 * 60 * 1000;
const tomorrow = new Date(Date.now() + 24 * HOUR);
tomorrow.setMinutes(0, 0, 0);

const part: EventPart = {
  type: 'event',
  eventId: 'event-1',
  name: 'Raid night: Molten Core',
  description: 'Bring fire resistance gear and consumables. We start on time.',
  startsAt: tomorrow.toISOString(),
  durationMinutes: 120,
  maxSlots: 5,
};

function person(id: string, displayName: string): MessageAuthor {
  return { id, username: id, displayName, avatarUrl: null };
}

const host = person('host', 'Zara Owner');
const players = [
  host,
  person('ada', 'Ada Member'),
  person('mina', 'Mina Cole'),
  person('rowan', 'Rowan Ash'),
  person('kai', 'Kai Vance'),
  person('lena', 'Lena Frost'),
  person('otto', 'Otto Brand'),
];

function live(
  participants: MessageAuthor[],
  overrides: Partial<GuildEvent> = {},
): GuildEvent {
  return {
    id: part.eventId,
    guildId: 'guild-1',
    channelId: 'channel-1',
    messageId: 'message-1',
    creator: host,
    name: part.name,
    description: part.description,
    startsAt: part.startsAt,
    durationMinutes: part.durationMinutes,
    endsAt: new Date(tomorrow.getTime() + 2 * HOUR).toISOString(),
    maxSlots: part.maxSlots,
    participants,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

const meta = {
  title: 'Components/EventCard',
  component: EventCard,
  args: {
    part,
    event: live(players.slice(0, 2)),
    currentUserId: 'rowan',
    onJoinChange: () => undefined,
  },
} satisfies Meta<typeof EventCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Upcoming: Story = {};

export const Joined: Story = {
  args: { event: live(players.slice(0, 4)) },
};

export const Full: Story = {
  args: {
    event: live([players[0], players[1], players[2], players[4], players[5]]),
  },
};

export const ManyParticipants: Story = {
  args: {
    part: { ...part, maxSlots: 20 },
    event: live(players, { maxSlots: 20 }),
  },
};

export const Live: Story = {
  args: { now: new Date(tomorrow.getTime() + HOUR) },
};

export const Ended: Story = {
  args: { now: new Date(tomorrow.getTime() + 3 * HOUR) },
};

export const CreatorView: Story = {
  args: { currentUserId: 'host' },
};

export const Updating: Story = { args: { busy: true } };

export const WithError: Story = {
  args: { error: 'This event is full or has ended.' },
};

export const SnapshotOnly: Story = {
  args: { event: undefined, onJoinChange: undefined },
};
