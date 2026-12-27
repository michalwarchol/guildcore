import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SteamIntegrationCard } from './SteamIntegrationCard';
import { linkedSteam } from './steam-integration-fixtures';

const meta = {
  title: 'Components/SteamIntegrationCard',
  component: SteamIntegrationCard,
  args: {
    integration: { linked: false },
    onConnect: fn(),
    onShowOnProfileChange: fn(),
    onDisconnect: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 560 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SteamIntegrationCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unlinked: Story = {};

export const Connecting: Story = {
  args: { connecting: true },
};

export const WaitingForBrowser: Story = {
  args: { waitingForBrowser: true },
};

export const Linked: Story = {
  args: { integration: linkedSteam },
};

export const LinkedHidden: Story = {
  args: { integration: { ...linkedSteam, showOnProfile: false } },
};

export const LinkedPrivateProfile: Story = {
  args: { integration: { ...linkedSteam, visibility: 'private' } },
};

export const LinkedNoApiData: Story = {
  args: {
    integration: {
      ...linkedSteam,
      personaName: null,
      profileUrl: null,
      visibility: 'unknown',
      lastSyncedAt: null,
    },
  },
};

export const SavingVisibility: Story = {
  args: { integration: linkedSteam, savingVisibility: true },
};

export const Loading: Story = {
  args: { integration: undefined },
};

export const LoadError: Story = {
  args: { integration: undefined, loadError: true },
};
