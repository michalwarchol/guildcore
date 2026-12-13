import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemberName } from './MemberName';

const meta = {
  title: 'Components/MemberName',
  component: MemberName,
  args: {
    children: 'Rowan Ash',
  },
} satisfies Meta<typeof MemberName>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Administrator: Story = {
  args: { tier: 'administrator' },
};

export const Moderator: Story = {
  args: { tier: 'moderator' },
};

export const Member: Story = {
  args: { tier: 'member' },
};

export const Unknown: Story = {};
