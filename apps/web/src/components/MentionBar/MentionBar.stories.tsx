import type { Meta, StoryObj } from '@storybook/react-vite';
import { MentionBar } from './MentionBar';

const meta = {
  title: 'Components/MentionBar',
  component: MentionBar,
  args: {
    count: 1,
    onJump: () => undefined,
  },
} satisfies Meta<typeof MentionBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OneMention: Story = {};

export const ManyMentions: Story = { args: { count: 12 } };
