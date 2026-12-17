import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { NotificationRow } from './NotificationRow';
import {
  eventUpdatedNotification,
  joinedNotification,
  promotedNotification,
} from './fixtures';

const meta = {
  title: 'Components/NotificationRow',
  component: NotificationRow,
  args: {
    notification: joinedNotification,
    onSelect: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 400 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NotificationRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const GuildJoined: Story = {};

export const RoleChanged: Story = {
  args: { notification: promotedNotification },
};

export const Demoted: Story = {
  args: {
    notification: {
      ...promotedNotification,
      data: {
        guildName: 'Ashen Keep',
        actorName: 'Mina Cole',
        fromTier: 'administrator',
        toTier: 'member',
      },
    },
  },
};

export const EventUpdated: Story = {
  args: { notification: eventUpdatedNotification },
};

export const Read: Story = {
  args: { notification: { ...eventUpdatedNotification, read: true } },
};
