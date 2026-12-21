import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { guildMembersQueryKey, type GuildMemberList } from '../../api/guilds';
import { MembersSection } from './MembersSection';

const guildId = 'guild-1';

const members: GuildMemberList = {
  ownerId: 'user-owner',
  canManageMembers: true,
  viewerTier: 'administrator',
  online: [
    {
      id: 'user-owner',
      username: 'zara',
      displayName: 'Zara Owner',
      avatarUrl: null,
      joinedAt: '2026-01-01T00:00:00.000Z',
      tier: 'administrator',
    },
    {
      id: 'user-mia',
      username: 'mia',
      displayName: 'Mia Moderator',
      avatarUrl: null,
      joinedAt: '2026-01-01T12:00:00.000Z',
      tier: 'moderator',
    },
  ],
  offline: [
    {
      id: 'user-ada',
      username: 'ada',
      displayName: 'Ada Member',
      avatarUrl: null,
      joinedAt: '2026-01-02T00:00:00.000Z',
      tier: 'member',
    },
  ],
};

function SeededSidebar({
  list,
  failed = false,
}: {
  list?: GuildMemberList;
  failed?: boolean;
}): React.JSX.Element {
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          staleTime: Infinity,
          refetchOnMount: false,
        },
      },
    });
    const queryKey = guildMembersQueryKey(guildId);
    if (failed) {
      queryClient
        .getQueryCache()
        .build(queryClient, { queryKey })
        .setState({
          data: undefined,
          dataUpdateCount: 0,
          dataUpdatedAt: 0,
          error: new Error('Members could not be loaded.'),
          errorUpdateCount: 1,
          errorUpdatedAt: Date.now(),
          fetchFailureCount: 1,
          fetchFailureReason: new Error('Members could not be loaded.'),
          fetchMeta: null,
          isInvalidated: false,
          status: 'error',
          fetchStatus: 'idle',
        });
      return queryClient;
    }
    queryClient.setQueryData(queryKey, list);
    return queryClient;
  });

  return (
    <QueryClientProvider client={client}>
      <div style={{ display: 'flex', height: 520 }}>
        <MembersSection guildId={guildId} />
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/MembersSection',
  component: MembersSection,
  args: {
    guildId,
  },
} satisfies Meta<typeof MembersSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Manager: Story = {
  render: () => <SeededSidebar list={members} />,
};

export const Member: Story = {
  render: () => (
    <SeededSidebar
      list={{ ...members, canManageMembers: false, viewerTier: 'member' }}
    />
  ),
};

export const Empty: Story = {
  render: () => (
    <SeededSidebar
      list={{
        ownerId: members.ownerId,
        canManageMembers: false,
        viewerTier: 'member',
        online: [],
        offline: [],
      }}
    />
  ),
};

export const LoadError: Story = {
  render: () => <SeededSidebar failed />,
};
