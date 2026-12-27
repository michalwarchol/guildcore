import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { currentUserQueryKey } from '../../api/auth';
import { channelTreeQueryKey } from '../../api/channels';
import { guildEventsQueryKey } from '../../api/event-cache';
import { guildMembersQueryKey } from '../../api/guilds';
import {
  channelTree,
  guildEvent,
  guildId,
  memberList,
  person,
} from '../EventSection/event-fixtures';
import { GuildSidebar } from './GuildSidebar';

function Seeded({
  canManage = false,
  withEvents = true,
}: {
  canManage?: boolean;
  withEvents?: boolean;
}): React.JSX.Element {
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, refetchOnMount: false },
      },
    });
    queryClient.setQueryData(currentUserQueryKey, {
      id: 'ada',
      username: 'ada',
      email: 'ada@example.com',
      displayName: 'Ada Member',
      avatarUrl: null,
      primaryGuildId: null,
    });
    queryClient.setQueryData(channelTreeQueryKey(guildId), channelTree);
    queryClient.setQueryData(
      guildMembersQueryKey(guildId),
      memberList(canManage),
    );
    queryClient.setQueryData(
      guildEventsQueryKey(guildId),
      withEvents
        ? [
            guildEvent('raid', {
              name: 'Raid night: Molten Core',
              participants: [
                person('host', 'Zara Owner'),
                person('ada', 'Ada Member'),
              ],
            }),
            guildEvent('scrim', {
              name: 'Scrim vs. Northwind',
              startsAt: new Date(Date.now() + 2 * 24 * 3_600_000).toISOString(),
            }),
          ]
        : [],
    );
    return queryClient;
  });

  return (
    <QueryClientProvider client={client}>
      <div style={{ display: 'flex', height: 560 }}>
        <GuildSidebar guildId={guildId} />
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/GuildSidebar',
  component: GuildSidebar,
  args: { guildId },
} satisfies Meta<typeof GuildSidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Member: Story = { render: () => <Seeded /> };

export const Manager: Story = { render: () => <Seeded canManage /> };

export const NoEvents: Story = { render: () => <Seeded withEvents={false} /> };
