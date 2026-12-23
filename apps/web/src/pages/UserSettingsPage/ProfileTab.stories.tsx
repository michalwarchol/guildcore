import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { ApiError } from '../../api/errors';
import { ProfileTab } from './ProfileTab';
import { settingsTabDecorator } from './settings-tab-decorator';
import { storyUser } from './user-settings-fixtures';

const meta = {
  title: 'Pages/UserSettingsPage/ProfileTab',
  component: ProfileTab,
  args: {
    user: storyUser,
    saving: false,
    onSave: fn(() => Promise.resolve()),
  },
  decorators: [settingsTabDecorator],
} satisfies Meta<typeof ProfileTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithAvatar: Story = {
  args: {
    user: { ...storyUser, avatarUrl: 'https://i.pravatar.cc/150?img=12' },
  },
};

export const Saving: Story = { args: { saving: true } };

/** Save to see the error. */
export const SaveError: Story = {
  args: {
    onSave: fn(() =>
      Promise.reject(new ApiError(500, {}, 'Something went wrong.')),
    ),
  },
};
