import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ApiError } from '../../api/errors';
import { UnlinkSteamDialog } from './UnlinkSteamDialog';

const meta = {
  title: 'Components/UnlinkSteamDialog',
  component: UnlinkSteamDialog,
  args: {
    open: true,
    pending: false,
    onClose: fn(),
    onConfirm: fn(() => Promise.resolve()),
  },
} satisfies Meta<typeof UnlinkSteamDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const Pending: Story = {
  args: { pending: true },
};

/** Submit any password to see the error. */
export const WrongPassword: Story = {
  args: {
    onConfirm: fn(() =>
      Promise.reject(
        new ApiError(
          400,
          { currentPassword: 'currentPassword is incorrect' },
          null,
        ),
      ),
    ),
  },
};
