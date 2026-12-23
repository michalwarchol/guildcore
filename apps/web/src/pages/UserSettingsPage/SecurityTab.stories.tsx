import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { SessionSummary } from '../../api/sessions';
import { SecurityTab } from './SecurityTab';
import { settingsTabDecorator } from './settings-tab-decorator';
import { storyActivity, storySessions } from './user-settings-fixtures';

const phone: SessionSummary = {
  id: 'session-phone',
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ip: '198.51.100.4',
  createdAt: '2026-12-05T08:00:00.000Z',
  lastSeenAt: '2026-12-12T21:30:00.000Z',
  expiresAt: '2026-12-19T08:00:00.000Z',
  current: false,
};

const meta = {
  title: 'Pages/UserSettingsPage/SecurityTab',
  component: SecurityTab,
  args: {
    sessions: {
      data: [...storySessions, phone],
      loading: false,
      failed: false,
    },
    activity: { data: storyActivity, loading: false, failed: false },
    changingPassword: false,
    revokingId: null,
    revokeFailedId: null,
    revokingOthers: false,
    revokeOthersFailed: false,
    onChangePassword: fn(() => Promise.resolve()),
    onRevoke: fn(),
    onRevokeOthers: fn(),
  },
  decorators: [settingsTabDecorator],
} satisfies Meta<typeof SecurityTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const OnlyThisDevice: Story = {
  args: { sessions: { data: storySessions, loading: false, failed: false } },
};

export const SigningOutSession: Story = { args: { revokingId: phone.id } };

export const SignOutFailed: Story = {
  args: { revokeFailedId: phone.id, revokeOthersFailed: true },
};

export const Loading: Story = {
  args: {
    sessions: { data: undefined, loading: true, failed: false },
    activity: { data: undefined, loading: true, failed: false },
  },
};

export const LoadError: Story = {
  args: {
    sessions: { data: undefined, loading: false, failed: true },
    activity: { data: undefined, loading: false, failed: true },
  },
};
