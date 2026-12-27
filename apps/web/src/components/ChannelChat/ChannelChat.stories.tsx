import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useState } from 'react';
import { currentUserQueryKey } from '../../api/auth';
import {
  messagesQueryKey,
  pinsQueryKey,
  type Message,
  type MessagePage,
} from '../../api/messages';
import { guildMembersQueryKey } from '../../api/guilds';
import {
  unreadMentionsQueryKey,
  type UnreadMentions,
} from '../../api/mentions';
import { ChannelChat } from './ChannelChat';

const channel = { id: 'channel-1', name: 'general', guildId: 'guild-1' };
const ROWAN = '11111111-1111-4111-8111-111111111111';
const MINA = '22222222-2222-4222-8222-222222222222';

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

function SeededChat({
  page,
  pins,
  mentions = { channels: [] },
  currentUserId = 'rowan',
}: {
  page: MessagePage;
  pins?: Message[];
  mentions?: UnreadMentions;
  currentUserId?: string;
}): React.JSX.Element {
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    queryClient.setQueryData(messagesQueryKey(channel.id), {
      pages: [page],
      pageParams: [undefined],
    });
    if (pins) {
      queryClient.setQueryData(pinsQueryKey(channel.id), { messages: pins });
    }
    queryClient.setQueryData(unreadMentionsQueryKey(channel.guildId), mentions);
    queryClient.setQueryData(guildMembersQueryKey(channel.guildId), {
      ownerId: MINA,
      canManageMembers: false,
      viewerTier: 'member',
      offline: [],
      online: [
        {
          id: MINA,
          username: 'mina',
          displayName: 'Mina Cole',
          avatarUrl: null,
          joinedAt: '2026-12-01T00:00:00.000Z',
          tier: 'administrator',
        },
        {
          id: ROWAN,
          username: 'rowan',
          displayName: 'Rowan Ash',
          avatarUrl: null,
          joinedAt: '2026-12-01T00:00:00.000Z',
          tier: 'member',
        },
      ],
    });
    queryClient.setQueryData(currentUserQueryKey, {
      id: currentUserId,
      username: 'rowan',
      email: 'rowan@example.com',
      displayName: 'Rowan Ash',
      avatarUrl: null,
      primaryGuildId: null,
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

const pinnedRules: Message = {
  ...message('1', 'Raid starts at nine. Bring potions.', 'rowan', 'Rowan Ash'),
  pinnedAt: '2026-12-03T15:10:00.000Z',
  pinnedBy: {
    id: 'mina',
    username: 'mina',
    displayName: 'Mina Cole',
    avatarUrl: null,
  },
};

/** The header's Pinned list, opened; a loaded pin scrolls into view. */
export const WithPinnedMessages: Story = {
  render: () => (
    <SeededChat
      page={{
        messages: [
          message('2', 'Save me a slot.', 'mina', 'Mina Cole'),
          pinnedRules,
        ],
        nextCursor: null,
      }}
      pins={[pinnedRules]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Pinned' }));
    await expect(
      canvas.getByRole('dialog', { name: 'Pinned messages' }),
    ).toBeVisible();
  },
};

/**
 * Two unread mentions of the reader: the bar jumps to the oldest one, and a
 * mention counts as read once it has stayed on screen for a moment.
 */
export const UnreadMentionPill: Story = {
  render: () => (
    <SeededChat
      currentUserId={ROWAN}
      mentions={{
        channels: [{ channelId: channel.id, count: 2, oldestMessageId: 'm1' }],
      }}
      page={{
        messages: [
          message('m3', `<@${ROWAN}> you in?`, MINA, 'Mina Cole'),
          message('m2', 'Bring potions.', MINA, 'Mina Cole'),
          message('m1', `Raid at nine, <@${ROWAN}> tanks.`, MINA, 'Mina Cole'),
        ],
        nextCursor: null,
      }}
    />
  ),
};
