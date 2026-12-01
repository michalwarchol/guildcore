import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import { gameTagsQueryKey, type GameTag } from '../../api/game-tags';
import { Button } from '../Button/Button';
import { CreateChannelModal } from './CreateChannelModal';

const tags: GameTag[] = [
  { slug: 'cs2', name: 'Counter-Strike 2' },
  { slug: 'dota2', name: 'Dota 2' },
  { slug: 'leagueoflegends', name: 'League of Legends' },
  { slug: 'battlefield6', name: 'Battlefield 6' },
];

function TaggedModal(
  props: React.ComponentProps<typeof CreateChannelModal>,
): React.JSX.Element {
  const [client] = useState(() => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    });
    queryClient.setQueryData(gameTagsQueryKey, tags);
    return queryClient;
  });

  return (
    <QueryClientProvider client={client}>
      <CreateChannelModal {...props} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/CreateChannelModal',
  component: CreateChannelModal,
  args: {
    guildId: 'guild-1',
    open: true,
    onClose: fn(),
  },
  render: (args) => <TaggedModal {...args} />,
} satisfies Meta<typeof CreateChannelModal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const ClosedUntilOpened: Story = {
  args: {
    open: false,
  },
  render: function ClosedUntilOpenedStory(args) {
    const [open, setOpen] = useState(args.open);
    return (
      <>
        <Button type="button" onClick={() => setOpen(true)}>
          New channel
        </Button>
        <TaggedModal {...args} open={open} onClose={() => setOpen(false)} />
      </>
    );
  },
};
