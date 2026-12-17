import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import {
  eventUpdatedNotification,
  joinedNotification,
} from '../NotificationRow/fixtures';
import { NotificationsMenu } from '../NotificationsMenu/NotificationsMenu';
import { Header, type HeaderGuild } from './Header';

const portrait = `https://i.pravatar.cc/150?img=12`;

const guilds: HeaderGuild[] = [
  { id: 'ashen', name: 'Ashen Keep', iconUrl: portrait },
  { id: 'north', name: 'Northwatch', iconUrl: null },
];

const meta = {
  title: 'Components/Header',
  component: Header,
  args: {
    guilds,
    selectedGuildId: 'ashen',
    onGuildChange: () => undefined,
    user: { displayName: 'Rowan Ash', username: 'rowan', avatarUrl: null },
    onOpenUserSettings: fn(),
    onLogout: fn(),
  },
} satisfies Meta<typeof Header>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SignedIn: Story = {
  render: function SignedInStory(args) {
    const [selectedGuildId, setSelectedGuildId] = useState(
      args.selectedGuildId,
    );
    return (
      <Header
        {...args}
        selectedGuildId={selectedGuildId}
        onGuildChange={setSelectedGuildId}
      />
    );
  },
};

export const WithNotifications: Story = {
  render: function WithNotificationsStory(args) {
    const [open, setOpen] = useState(false);
    return (
      <Header
        {...args}
        notifications={
          <NotificationsMenu
            open={open}
            onOpenChange={setOpen}
            notifications={[eventUpdatedNotification, joinedNotification]}
            unreadCount={2}
            onSelect={() => setOpen(false)}
          />
        }
      />
    );
  },
};
