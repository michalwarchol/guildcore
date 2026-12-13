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
  tier: 'member',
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

export const Tiers: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gap: 4, width: 240 }}>
      <MemberRow
        {...args}
        member={{ ...member, displayName: 'Zara Owner', tier: 'administrator' }}
      />
      <MemberRow
        {...args}
        member={{ ...member, displayName: 'Mia Moderator', tier: 'moderator' }}
      />
      <MemberRow {...args} member={{ ...member, tier: 'member' }} />
    </div>
  ),
};
