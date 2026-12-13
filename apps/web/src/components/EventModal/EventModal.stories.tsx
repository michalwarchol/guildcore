import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { EventDetails } from '../../api/events';
import { Button } from '../Button/Button';
import { EventModal } from './EventModal';

const event: EventDetails = {
  id: 'event-1',
  channelId: 'channel-1',
  name: 'Raid night',
  description: 'Bring potions and a working microphone.',
  startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  durationMinutes: 120,
  maxSlots: 8,
};

function Harness({
  startOpen = true,
  updating,
}: {
  startOpen?: boolean;
  updating?: EventDetails;
}): React.JSX.Element {
  const [client] = useState(() => new QueryClient());
  const [open, setOpen] = useState(startOpen);
  return (
    <QueryClientProvider client={client}>
      <Button type="button" onClick={() => setOpen(true)}>
        {updating ? 'Update event' : 'New event'}
      </Button>
      <EventModal
        channelId="channel-1"
        channelName="raids"
        event={updating}
        open={open}
        onClose={() => setOpen(false)}
      />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/EventModal',
  component: EventModal,
  args: {
    channelId: 'channel-1',
    channelName: 'raids',
    open: true,
    onClose: () => undefined,
  },
  render: () => <Harness />,
} satisfies Meta<typeof EventModal>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Submitting without an API shows the "could not be reached" error. */
export const Create: Story = {};

export const Update: Story = { render: () => <Harness updating={event} /> };

/** A duration that is not a preset is added to the list. */
export const UpdateWithCustomDuration: Story = {
  render: () => <Harness updating={{ ...event, durationMinutes: 75 }} />,
};

export const Closed: Story = { render: () => <Harness startOpen={false} /> };
