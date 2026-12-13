import type { Meta, StoryObj } from '@storybook/react-vite';
import { TypingRow } from './TypingRow';

const AVATAR =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"%3E%3Crect width="40" height="40" fill="%2343b581"/%3E%3Ccircle cx="20" cy="16" r="7" fill="%23fff"/%3E%3C/svg%3E';

const meta = {
  title: 'Components/TypingRow',
  component: TypingRow,
  args: {
    user: { displayName: 'Rowan Ash', avatarUrl: null },
  },
} satisfies Meta<typeof TypingRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Moderator: Story = {
  args: {
    tier: 'moderator',
  },
};

export const WithAvatar: Story = {
  args: {
    user: { displayName: 'Mina Cole', avatarUrl: AVATAR },
  },
};

export const LongName: Story = {
  args: {
    user: {
      displayName:
        'Sir Reginald Featherstonehaugh the Third, Keeper of the Raid Calendar',
      avatarUrl: null,
    },
  },
};
