import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { channelTreeQueryKey } from '../../api/channels';
import { guildEventsQueryKey } from '../../api/event-cache';
import type { GuildEvent } from '../../api/events';
import { guildMembersQueryKey } from '../../api/guilds';
import {
  channelTree,
  guildEvent,
  guildId,
  memberList,
  person,
} from './event-fixtures';
import { EventSection } from './EventSection';

const events: GuildEvent[] = [
  guildEvent('live', {
    name: 'Ranked grind',
    startsAt: new Date(Date.now() - 30 * 60_000).toISOString(),
  }),
  guildEvent('raid', {
    name: 'Raid night: Molten Core',
    participants: [person('host', 'Zara Owner'), person('ada', 'Ada Member')],
  }),
  guildEvent('mine', {
    name: 'Scrim vs. Northwind',
    creator: person('ada', 'Ada Member'),
    startsAt: new Date(Date.now() + 3 * 24 * 3_600_000).toISOString(),
    maxSlots: 10,
  }),
];

function Seeded({
  list,
  canManage = false,
  state = 'ready',
}: {
  list?: GuildEvent[];
  canManage?: boolean;
  state?: 'ready' | 'loading' | 'error';
}): React.JSX.Element {
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, refetchOnMount: false },
      },
    });
    queryClient.setQueryData(channelTreeQueryKey(guildId), channelTree);
    queryClient.setQueryData(
      guildMembersQueryKey(guildId),
      memberList(canManage),
    );
    const key = guildEventsQueryKey(guildId);
    if (state === 'ready') {
      queryClient.setQueryData(key, list ?? []);
    } else if (state === 'error') {
      queryClient
        .getQueryCache()
        .build(queryClient, { queryKey: key })
        .setState({
          status: 'error',
          error: new Error('Events could not be loaded.'),
          fetchStatus: 'idle',
        });
    } else {
      queryClient.setQueryDefaults(key, {
        queryFn: () => new Promise(() => {}),
      });
    }
    return queryClient;
  });

  return (
    <QueryClientProvider client={client}>
      <div style={{ width: 240, background: 'var(--color-surface)' }}>
        <EventSection guildId={guildId} currentUserId="ada" />
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/EventSection',
  component: EventSection,
  args: { guildId, currentUserId: 'ada' },
} satisfies Meta<typeof EventSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Member: Story = { render: () => <Seeded list={events} /> };

export const Manager: Story = {
  render: () => <Seeded list={events} canManage />,
};

export const Empty: Story = { render: () => <Seeded list={[]} /> };

export const Loading: Story = { render: () => <Seeded state="loading" /> };

export const LoadError: Story = { render: () => <Seeded state="error" /> };
