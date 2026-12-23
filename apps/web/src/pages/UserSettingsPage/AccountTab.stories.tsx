import type { Meta, StoryObj } from '@storybook/react-vite';
import { linkedSteam } from '../../components/SteamIntegrationCard/steam-integration-fixtures';
import { AccountTab } from './AccountTab';
import { settingsTabDecorator } from './settings-tab-decorator';
import { accountProps, integrationsProps } from './user-settings-fixtures';

const meta = {
  title: 'Pages/UserSettingsPage/AccountTab',
  component: AccountTab,
  args: accountProps,
  decorators: [settingsTabDecorator],
} satisfies Meta<typeof AccountTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SteamNotConnected: Story = {};

export const SteamConnected: Story = {
  args: {
    integrations: {
      ...integrationsProps,
      steam: { data: linkedSteam, loading: false, failed: false },
    },
  },
};

export const OwnsGuilds: Story = {
  args: { ownedGuildNames: ['Ashen Keep', 'Night Watch'] },
};
