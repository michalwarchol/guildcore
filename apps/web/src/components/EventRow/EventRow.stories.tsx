import type { Meta, StoryObj } from '@storybook/react-vite';
import type { GuildEvent } from '../../api/events';
import { eventMenuOptions } from './event-menu';
import { EventRow } from './EventRow';

const start = new Date(Date.now() + 26 * 60 * 60 * 1000);
start.setMinutes(0, 0, 0);

const event: GuildEvent = {
  id: 'event-1',
  guildId: 'guild-1',
  channelId: 'channel-1',
  messageId: 'message-1',
  creator: {
    id: 'host',
    username: 'zara',
    displayName: 'Zara Owner',
    avatarUrl: null,
  },
  name: 'Raid night: Molten Core',
  description: '',
  startsAt: start.toISOString(),
  durationMinutes: 120,
  endsAt: new Date(start.getTime() + 2 * 60 * 60 * 1000).toISOString(),
  maxSlots: 5,
  participants: [
    {
      id: 'host',
      username: 'zara',
      displayName: 'Zara Owner',
      avatarUrl: null,
    },
    { id: 'ada', username: 'ada', displayName: 'Ada Member', avatarUrl: null },
  ],
  createdAt: new Date().toISOString(),
};

const meta = {
  title: 'Components/EventRow',
  component: EventRow,
  args: { event, channelName: 'raids' },
  decorators: [
    (Story) => (
      <div style={{ width: 240, background: 'var(--color-surface)' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EventRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Going: Story = { args: { currentUserId: 'ada' } };

export const Live: Story = {
  args: { now: new Date(start.getTime() + 30 * 60 * 1000) },
};

export const WithActions: Story = {
  args: {
    options: eventMenuOptions(event, {
      onUpdate: () => undefined,
      onRemove: () => undefined,
    }),
  },
};
