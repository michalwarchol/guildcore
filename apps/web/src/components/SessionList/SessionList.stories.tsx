import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { SessionSummary } from '../../api/sessions';
import { SessionList } from './SessionList';

const sessions: SessionSummary[] = [
  {
    id: 'session-current',
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    ip: '203.0.113.7',
    createdAt: '2026-12-01T10:00:00.000Z',
    lastSeenAt: '2026-12-13T10:00:00.000Z',
    expiresAt: '2026-12-27T10:00:00.000Z',
    current: true,
  },
  {
    id: 'session-phone',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    ip: '198.51.100.4',
    createdAt: '2026-12-05T08:00:00.000Z',
    lastSeenAt: '2026-12-12T21:30:00.000Z',
    expiresAt: '2026-12-19T08:00:00.000Z',
    current: false,
  },
  {
    id: 'session-unknown',
    userAgent: null,
    ip: null,
    createdAt: '2026-11-30T18:00:00.000Z',
    lastSeenAt: '2026-11-30T18:05:00.000Z',
    expiresAt: '2026-12-14T18:00:00.000Z',
    current: false,
  },
];

const meta = {
  title: 'Components/SessionList',
  component: SessionList,
  args: {
    sessions,
    onRevoke: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 640 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SessionList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Revoking: Story = {
  args: { pendingId: 'session-phone' },
};

export const RevokeFailed: Story = {
  args: { failedId: 'session-phone' },
};
