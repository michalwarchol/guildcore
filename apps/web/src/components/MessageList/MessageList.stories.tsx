import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { Message } from '../../api/messages';
import { MessageList } from './MessageList';

function message(
  id: string,
  text: string,
  authorName: string,
  createdAt: string,
): Message {
  return {
    id,
    channelId: 'channel-1',
    author: {
      id: authorName,
      username: authorName.toLowerCase(),
      displayName: authorName,
      avatarUrl: null,
    },
    clientMessageId: null,
    kind: 'user',
    parts: [{ type: 'text', text }],
    createdAt,
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

const conversation = [
  message('1', 'Raid starts at nine.', 'Rowan Ash', '2026-12-03T15:00:00.000Z'),
  message('2', 'I can bring potions.', 'Rowan Ash', '2026-12-03T15:01:00.000Z'),
  message('3', 'Save me a slot.', 'Mina Cole', '2026-12-03T15:04:00.000Z'),
];

const meta = {
  title: 'Components/MessageList',
  component: MessageList,
  args: {
    messages: conversation,
    hasOlder: false,
    loadingOlder: false,
    onLoadOlder: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ display: 'flex', height: 360 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MessageList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Conversation: Story = {};

export const Empty: Story = {
  args: {
    messages: [],
  },
};

export const LoadingOlder: Story = {
  args: {
    hasOlder: true,
    loadingOlder: true,
  },
};

export const WithTypingUsers: Story = {
  args: {
    typingUsers: [
      { id: 'mina', displayName: 'Mina Cole', avatarUrl: null },
      { id: 'ivo', displayName: 'Ivo Park', avatarUrl: null },
    ],
  },
};
