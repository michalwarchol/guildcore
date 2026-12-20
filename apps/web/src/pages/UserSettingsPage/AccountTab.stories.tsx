import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { UserProfile } from '../../api/auth';
import type { SteamIntegration } from '../../api/steam';
import { linkedSteam } from '../../components/SteamIntegrationCard/steam-integration-fixtures';
import { useStoryFetch } from '../../test/story-fetch';
import { AccountTab } from './AccountTab';

const user: UserProfile = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
};

function SeededTab({ steam }: { steam: SteamIntegration }): React.JSX.Element {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  useStoryFetch((path) => {
    if (path === '/api/v1/guilds') {
      return Response.json([]);
    }
    if (path === '/api/v1/integrations/steam') {
      return Response.json(steam);
    }
    return null;
  });
  return (
    <QueryClientProvider client={client}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 32,
          width: 640,
        }}
      >
        <AccountTab user={user} />
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Pages/UserSettingsPage/AccountTab',
  component: AccountTab,
  args: { user },
  render: () => <SeededTab steam={{ linked: false }} />,
} satisfies Meta<typeof AccountTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SteamNotConnected: Story = {};

export const SteamConnected: Story = {
  render: () => <SeededTab steam={linkedSteam} />,
};
