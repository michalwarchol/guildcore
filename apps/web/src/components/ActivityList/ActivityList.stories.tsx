import type { Meta, StoryObj } from '@storybook/react-vite';
import type { AuthActivity } from '../../api/sessions';
import { ActivityList } from './ActivityList';

const events: AuthActivity[] = [
  {
    id: 'event-6',
    action: 'steam_login',
    ip: '203.0.113.7',
    createdAt: '2026-12-14T08:00:00.000Z',
  },
  {
    id: 'event-5',
    action: 'steam_link',
    ip: '203.0.113.7',
    createdAt: '2026-12-13T18:00:00.000Z',
  },
  {
    id: 'event-4',
    action: 'session_revoke',
    ip: '203.0.113.7',
    createdAt: '2026-12-13T09:00:00.000Z',
  },
  {
    id: 'event-3',
    action: 'login_failure',
    ip: '192.0.2.9',
    createdAt: '2026-12-12T22:00:00.000Z',
  },
  {
    id: 'event-2',
    action: 'password_change',
    ip: '203.0.113.7',
    createdAt: '2026-12-10T12:00:00.000Z',
  },
  {
    id: 'event-1',
    action: 'register',
    ip: null,
    createdAt: '2026-12-01T10:00:00.000Z',
  },
];

const meta = {
  title: 'Components/ActivityList',
  component: ActivityList,
  args: { events },
  decorators: [
    (Story) => (
      <div style={{ width: 640 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ActivityList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = {
  args: { events: [] },
};
