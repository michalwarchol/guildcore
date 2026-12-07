import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { InvitationSummary } from '../../api/invitations';
import { InvitationList } from './InvitationList';

const invitations: InvitationSummary[] = [
  {
    id: 'invite-1',
    createdBy: 'rowan',
    createdAt: '2026-12-07T09:00:00.000Z',
    expiresAt: '2026-12-08T09:00:00.000Z',
  },
  {
    id: 'invite-2',
    createdBy: 'mira',
    createdAt: '2026-12-06T15:30:00.000Z',
    expiresAt: '2026-12-07T15:30:00.000Z',
  },
];

const meta = {
  title: 'Components/InvitationList',
  component: InvitationList,
  args: {
    invitations,
    currentUserId: 'rowan',
    pendingId: null,
    failedId: null,
    onRevoke: fn(),
  },
} satisfies Meta<typeof InvitationList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Several: Story = {};

export const Empty: Story = {
  args: {
    invitations: [],
  },
};

export const RevokePending: Story = {
  args: {
    pendingId: 'invite-1',
  },
};
