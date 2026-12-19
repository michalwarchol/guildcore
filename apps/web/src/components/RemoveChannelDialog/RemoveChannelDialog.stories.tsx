import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { RemoveChannelDialog } from './RemoveChannelDialog';

const meta = {
  title: 'Components/RemoveChannelDialog',
  component: RemoveChannelDialog,
  args: {
    open: true,
    channelName: 'general',
    onCancel: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof RemoveChannelDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Removing: Story = { args: { pending: true } };

export const LongName: Story = {
  args: { channelName: 'weekend-raids-and-late-night-dungeon-runs-planning' },
};

export const WithError: Story = {
  args: { error: 'Channel could not be removed.' },
};
