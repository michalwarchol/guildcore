import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { GuildMember } from '../../api/guilds';
import { MemberRow } from './MemberRow';

const member: GuildMember = {
  id: 'user-1',
  username: 'rowan',
  displayName: 'Rowan Ash',
  avatarUrl: null,
  joinedAt: '2026-01-01T00:00:00.000Z',
};

const meta = {
  title: 'Components/MemberRow',
  component: MemberRow,
  args: {
    member,
  },
} satisfies Meta<typeof MemberRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NameOnly: Story = {};

export const WithRemoveAction: Story = {
  args: {
    options: [
      {
        id: 'remove',
        label: 'Remove from guild',
        variant: 'danger',
        onClick: fn(),
      },
    ],
  },
};
