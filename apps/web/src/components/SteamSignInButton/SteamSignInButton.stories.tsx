import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SteamSignInButton } from './SteamSignInButton';

const meta = {
  title: 'Components/SteamSignInButton',
  component: SteamSignInButton,
  args: { onClick: fn() },
} satisfies Meta<typeof SteamSignInButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = {
  args: { loading: true },
};
