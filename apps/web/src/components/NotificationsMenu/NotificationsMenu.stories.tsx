import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import type { AppNotification } from '../../api/notifications';
import {
  eventUpdatedNotification,
  joinedNotification,
  promotedNotification,
} from '../NotificationRow/fixtures';
import { NotificationsMenu } from './NotificationsMenu';

const notifications: AppNotification[] = [
  eventUpdatedNotification,
  promotedNotification,
  { ...joinedNotification, read: true },
];

const many: AppNotification[] = Array.from({ length: 20 }, (_, index) => ({
  ...joinedNotification,
  id: `joined-${index}`,
  read: index > 2,
  createdAt: new Date(Date.UTC(2026, 11, 16, 12 - index)).toISOString(),
  data: { guildName: `Guild ${index + 1}` },
}));

const meta = {
  title: 'Components/NotificationsMenu',
  component: NotificationsMenu,
  args: {
    open: true,
    onOpenChange: fn(),
    notifications,
    unreadCount: 2,
    onSelect: fn(),
    onLoadMore: fn(),
  },
  decorators: [
    (Story) => (
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          minHeight: 520,
          padding: 24,
        }}
      >
        <Story />
      </div>
    ),
  ],
  render: function MenuStory(args) {
    const [open, setOpen] = useState(args.open);
    return (
      <NotificationsMenu
        {...args}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          args.onOpenChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof NotificationsMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unread: Story = {};

export const Closed: Story = {
  args: { open: false },
};

export const NothingUnread: Story = {
  args: {
    open: false,
    unreadCount: 0,
    notifications: notifications.map((entry) => ({ ...entry, read: true })),
  },
};

export const ManyUnread: Story = {
  args: { open: false, unreadCount: 128 },
};

export const Empty: Story = {
  args: { notifications: [], unreadCount: 0 },
};

export const Loading: Story = {
  args: { notifications: undefined, loading: true, unreadCount: 0 },
};

export const LoadError: Story = {
  args: { notifications: undefined, error: true, unreadCount: 0 },
};

export const WithOlderPages: Story = {
  args: { notifications: many, unreadCount: 3, hasMore: true },
};
