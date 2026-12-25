import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { WelcomeHome } from './WelcomeHome';

const meta = {
  title: 'Components/WelcomeHome',
  component: WelcomeHome,
  args: { displayName: 'Rowan Ash', onCreateGuild: fn() },
} satisfies Meta<typeof WelcomeHome>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
