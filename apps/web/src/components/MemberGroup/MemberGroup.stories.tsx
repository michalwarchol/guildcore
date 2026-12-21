import type { Meta, StoryObj } from '@storybook/react-vite';
import type { GuildMember } from '../../api/guilds';
import { MemberRow } from '../MemberRow/MemberRow';
import { MemberGroup } from './MemberGroup';

const members: GuildMember[] = [
  {
    id: 'user-owner',
    username: 'zara',
    displayName: 'Zara Owner',
    avatarUrl: null,
    joinedAt: '2026-01-01T00:00:00.000Z',
    tier: 'administrator',
  },
  {
    id: 'user-ada',
    username: 'ada',
    displayName: 'Ada Member',
    avatarUrl: null,
    joinedAt: '2026-01-02T00:00:00.000Z',
    tier: 'member',
  },
];

const meta = {
  title: 'Components/MemberGroup',
  component: MemberGroup,
  args: {
    title: 'Online',
    count: members.length,
    children: members.map((member) => (
      <li key={member.id}>
        <MemberRow member={member} />
      </li>
    )),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 240 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MemberGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const Collapsed: Story = {
  args: { defaultExpanded: false },
};

export const Offline: Story = {
  args: {
    title: 'Offline',
    children: members.map((member) => (
      <li key={member.id}>
        <MemberRow member={member} offline />
      </li>
    )),
  },
};
