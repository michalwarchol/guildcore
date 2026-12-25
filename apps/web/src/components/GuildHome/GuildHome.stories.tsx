import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import {
  channelTree,
  guildEvent,
  person,
} from '../EventSection/event-fixtures';
import { GuildHome, type GuildHomeProps } from './GuildHome';
import {
  guild,
  mention,
  playing,
  readEntry,
  seedHall,
  textChannel,
  user,
  type HallData,
} from './guild-home-fixtures';

const channels = [
  textChannel('raids', 'raids'),
  textChannel('general', 'general'),
  textChannel('loot', 'loot-council'),
];

const busy: HallData = {
  tree: { ...channelTree, channels },
  readState: [
    readEntry('general', '2026-12-02T10:00:00.000Z'),
    readEntry('loot', '2026-12-02T09:00:00.000Z'),
  ],
  steam: [playing('ada', 'Dota 2'), playing('host', 'Counter-Strike 2')],
};

const raid = guildEvent('raid', {
  name: 'Raid night: Molten Core',
  description: 'Bring fire resistance.',
  startsAt: new Date(Date.now() + 40 * 60_000).toISOString(),
  participants: [person('host', 'Zara Owner'), person('ada', 'Ada Member')],
});

function Seeded({
  data,
  ...props
}: GuildHomeProps & { data: HallData }): React.JSX.Element {
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity, refetchOnMount: false },
      },
    });
    seedHall(queryClient, data);
    return queryClient;
  });
  return (
    <QueryClientProvider client={client}>
      <GuildHome {...props} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/GuildHome',
  component: Seeded,
  args: { guild, user, data: {}, onOpenChannel: fn(), onInvite: fn() },
} satisfies Meta<typeof Seeded>;

export default meta;

type Story = StoryObj<typeof meta>;

export const EventSoon: Story = { args: { data: { ...busy, events: [raid] } } };

export const Mentioned: Story = {
  args: {
    data: { ...busy, events: [raid], mentions: [mention('raids', 2)] },
  },
};

export const Unread: Story = { args: { data: busy } };

export const Playing: Story = { args: { data: { steam: busy.steam } } };

export const Quiet: Story = {};

export const Narrow: Story = {
  args: Mentioned.args,
  render: (args) => (
    <div style={{ width: 340 }}>
      <Seeded {...args} />
    </div>
  ),
};

export const LongGuildName: Story = {
  args: {
    guild: {
      ...guild,
      name: 'The Most Honourable Order of the Ashen Keep and Its Many Wandering Allies',
    },
  },
};

export const SetupAsManager: Story = {
  args: { data: { tree: { ...channelTree, channels: [] } } },
};

export const SetupAsMember: Story = {
  args: { data: { tree: { canManage: false, sections: [], channels: [] } } },
};
