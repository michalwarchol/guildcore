import type { Meta, StoryObj } from '@storybook/react-vite';
import { RemoveEventDialog } from './RemoveEventDialog';

const meta = {
  title: 'Components/RemoveEventDialog',
  component: RemoveEventDialog,
  args: {
    open: true,
    eventName: 'Raid night: Molten Core',
    onCancel: () => undefined,
    onConfirm: () => undefined,
  },
} satisfies Meta<typeof RemoveEventDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Removing: Story = { args: { pending: true } };

export const WithError: Story = {
  args: { error: 'Event could not be removed.' },
};
