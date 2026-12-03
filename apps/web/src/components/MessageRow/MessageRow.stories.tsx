import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Message } from '../../api/messages';
import { MessageRow } from './MessageRow';

const message: Message = {
  id: 'message-1',
  channelId: 'channel-1',
  author: {
    id: 'user-1',
    username: 'rowan',
    displayName: 'Rowan Ash',
    avatarUrl: null,
  },
  clientMessageId: null,
  kind: 'user',
  parts: [{ type: 'text', text: 'Anyone playing tonight?' }],
  createdAt: '2026-12-03T15:04:00.000Z',
  editedAt: null,
  deletedAt: null,
};

const meta = {
  title: 'Components/MessageRow',
  component: MessageRow,
  args: {
    message,
    showAuthor: true,
  },
} satisfies Meta<typeof MessageRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithAuthor: Story = {};

export const Continuation: Story = {
  args: {
    showAuthor: false,
  },
};

export const Deleted: Story = {
  args: {
    message: {
      ...message,
      parts: [],
      deletedAt: '2026-12-03T16:00:00.000Z',
    },
  },
};
