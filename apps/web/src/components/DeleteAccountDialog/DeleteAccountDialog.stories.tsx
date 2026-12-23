import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ApiError } from '../../api/errors';
import { DeleteAccountDialog } from './DeleteAccountDialog';

const meta = {
  title: 'Components/DeleteAccountDialog',
  component: DeleteAccountDialog,
  args: {
    open: true,
    username: 'rowan',
    pending: false,
    onClose: fn(),
    onConfirm: fn(() => Promise.resolve()),
  },
} satisfies Meta<typeof DeleteAccountDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const Pending: Story = {
  args: { pending: true },
};

/** Type the username and any password, then submit, to see the error. */
export const OwnsGuilds: Story = {
  args: {
    onConfirm: fn(() => Promise.reject(new ApiError(409, {}, null))),
  },
};
