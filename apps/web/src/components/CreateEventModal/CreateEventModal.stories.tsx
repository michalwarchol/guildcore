import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../Button/Button';
import { CreateEventModal } from './CreateEventModal';

function Harness({
  startOpen = true,
}: {
  startOpen?: boolean;
}): React.JSX.Element {
  const [client] = useState(() => new QueryClient());
  const [open, setOpen] = useState(startOpen);
  return (
    <QueryClientProvider client={client}>
      <Button type="button" onClick={() => setOpen(true)}>
        New event
      </Button>
      <CreateEventModal
        channelId="channel-1"
        channelName="raids"
        open={open}
        onClose={() => setOpen(false)}
      />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/CreateEventModal',
  component: CreateEventModal,
  args: {
    channelId: 'channel-1',
    channelName: 'raids',
    open: true,
    onClose: () => undefined,
  },
  render: () => <Harness />,
} satisfies Meta<typeof CreateEventModal>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Submitting without an API shows the "could not be reached" error. */
export const Open: Story = {};

export const Closed: Story = { render: () => <Harness startOpen={false} /> };
