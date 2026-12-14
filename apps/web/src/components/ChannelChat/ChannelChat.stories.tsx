import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { currentUserQueryKey } from '../../api/auth';
import {
  messagesQueryKey,
  type Message,
  type MessagePage,
} from '../../api/messages';
import { ChannelChat } from './ChannelChat';

const channel = { id: 'channel-1', name: 'general', guildId: 'guild-1' };

function message(
  id: string,
  text: string,
  authorId: string,
  authorName: string,
): Message {
  return {
    id,
    channelId: channel.id,
    author: {
      id: authorId,
      username: authorId,
      displayName: authorName,
      avatarUrl: null,
    },
    clientMessageId: null,
    kind: 'user',
    parts: [{ type: 'text', text }],
    createdAt: '2026-12-03T15:04:00.000Z',
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

function SeededChat({ page }: { page: MessagePage }): React.JSX.Element {
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    queryClient.setQueryData(messagesQueryKey(channel.id), {
      pages: [page],
      pageParams: [undefined],
    });
    queryClient.setQueryData(currentUserQueryKey, {
      id: 'rowan',
      username: 'rowan',
      email: 'rowan@example.com',
      displayName: 'Rowan Ash',
      avatarUrl: null,
    });
    return queryClient;
  });

  return (
    <QueryClientProvider client={client}>
      <div style={{ display: 'flex', height: 560 }}>
        <ChannelChat channel={channel} />
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/ChannelChat',
  component: ChannelChat,
  args: {
    channel,
  },
} satisfies Meta<typeof ChannelChat>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithHistory: Story = {
  render: () => (
    <SeededChat
      page={{
        messages: [
          message('2', 'Save me a slot.', 'mina', 'Mina Cole'),
          message('1', 'Raid starts at nine.', 'rowan', 'Rowan Ash'),
        ],
        nextCursor: null,
      }}
    />
  ),
};

export const Empty: Story = {
  render: () => <SeededChat page={{ messages: [], nextCursor: null }} />,
};
