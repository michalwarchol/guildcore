import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Alert } from './Alert';

const meta = {
  title: 'Components/Alert',
  component: Alert,
  args: {
    message: 'Message copied',
    onDismiss: fn(),
  },
} satisfies Meta<typeof Alert>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Copied: Story = {};

export const Error: Story = {
  args: {
    message: 'Message could not be copied.',
    variant: 'danger',
  },
};
