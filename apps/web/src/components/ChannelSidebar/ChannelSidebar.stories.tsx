import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import {
  channelTreeQueryKey,
  type Channel,
  type ChannelTree,
} from '../../api/channels';
import { gameTagsQueryKey, type GameTag } from '../../api/game-tags';
import {
  unreadMentionsQueryKey,
  type UnreadMentions,
} from '../../api/mentions';
import { ChannelSidebar } from './ChannelSidebar';

const guildId = 'guild-1';
const raidsId = '11111111-1111-4111-8111-111111111111';
const tacticsId = '22222222-2222-4222-8222-222222222222';

function channel(
  id: string,
  name: string,
  type: Channel['type'],
  sectionId: string | null,
): Channel {
  return {
    id,
    guildId,
    sectionId,
    name,
    type,
    emoji: '⚔️',
    gameTag: null,
    position: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const gameTags: GameTag[] = [
  { slug: 'cs2', name: 'Counter-Strike 2' },
  { slug: 'dota2', name: 'Dota 2' },
  { slug: 'leagueoflegends', name: 'League of Legends' },
  { slug: 'battlefield6', name: 'Battlefield 6' },
];

const managedTree: ChannelTree = {
  canManage: true,
  sections: [
    {
      id: raidsId,
      guildId,
      name: 'Raids',
      position: 0,
      channels: [
        channel('channel-general', 'general', 'text', raidsId),
        channel('channel-voice', 'raid-voice', 'voice', raidsId),
      ],
    },
    {
      id: tacticsId,
      guildId,
      name: 'Tactics',
      position: 1,
      channels: [],
    },
  ],
  channels: [channel('channel-lobby', 'lobby', 'text', null)],
};

function SeededSidebar({
  tree,
  mentions = { channels: [] },
}: {
  tree: ChannelTree;
  mentions?: UnreadMentions;
}): React.JSX.Element {
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(
    null,
  );
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    queryClient.setQueryData(channelTreeQueryKey(guildId), tree);
    queryClient.setQueryData(gameTagsQueryKey, gameTags);
    queryClient.setQueryData(unreadMentionsQueryKey(guildId), mentions);
    return queryClient;
  });

  return (
    <QueryClientProvider client={client}>
      <div style={{ display: 'flex', height: 520 }}>
        <ChannelSidebar
          guildId={guildId}
          selectedChannelId={selectedChannelId}
          onSelectChannel={setSelectedChannelId}
        />
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/ChannelSidebar',
  component: ChannelSidebar,
  args: {
    guildId,
    selectedChannelId: null,
    onSelectChannel: fn(),
  },
} satisfies Meta<typeof ChannelSidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Manager: Story = {
  render: () => <SeededSidebar tree={managedTree} />,
};

export const Member: Story = {
  render: () => <SeededSidebar tree={{ ...managedTree, canManage: false }} />,
};

export const Empty: Story = {
  render: () => (
    <SeededSidebar tree={{ sections: [], channels: [], canManage: true }} />
  ),
};

/** Red counts next to channels with unread mentions of the reader. */
export const WithUnreadMentions: Story = {
  render: () => (
    <SeededSidebar
      tree={{ ...managedTree, canManage: false }}
      mentions={{
        channels: [
          { channelId: 'channel-general', count: 2, oldestMessageId: 'm-1' },
          { channelId: 'channel-lobby', count: 128, oldestMessageId: 'm-2' },
        ],
      }}
    />
  ),
};
