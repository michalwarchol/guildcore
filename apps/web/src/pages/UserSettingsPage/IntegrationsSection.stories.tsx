import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { SteamIntegration } from '../../api/steam';
import { linkedSteam } from '../../components/SteamIntegrationCard/steam-integration-fixtures';
import { useStoryFetch } from '../../test/story-fetch';
import { IntegrationsSection } from './IntegrationsSection';

type SectionState = SteamIntegration | 'loading' | 'error';

function SeededSection({ state }: { state: SectionState }): React.JSX.Element {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [integration, setIntegration] = useState(state);
  useStoryFetch((path, init) => {
    if (path !== '/api/v1/integrations/steam' || integration === 'loading') {
      return null;
    }
    if (integration === 'error') {
      return Response.json({ message: 'Unavailable' }, { status: 500 });
    }
    const method = init?.method ?? 'GET';
    if (method === 'DELETE') {
      setIntegration({ linked: false });
      return new Response(null, { status: 204 });
    }
    if (method === 'PATCH' && integration.linked) {
      const body = JSON.parse(
        typeof init?.body === 'string' ? init.body : '{}',
      ) as { showOnProfile: boolean };
      const next = { ...integration, showOnProfile: body.showOnProfile };
      setIntegration(next);
      return Response.json(next);
    }
    return Response.json(integration);
  });
  return (
    <QueryClientProvider client={client}>
      <div style={{ width: 640 }}>
        <IntegrationsSection />
      </div>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Pages/UserSettingsPage/IntegrationsSection',
  component: IntegrationsSection,
  render: () => <SeededSection state={{ linked: false }} />,
} satisfies Meta<typeof IntegrationsSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unlinked: Story = {};

/** Toggle visibility, or disconnect with any password. */
export const Linked: Story = {
  render: () => <SeededSection state={linkedSteam} />,
};

export const LinkedPrivateProfile: Story = {
  render: () => (
    <SeededSection state={{ ...linkedSteam, visibility: 'private' }} />
  ),
};

export const Loading: Story = {
  render: () => <SeededSection state="loading" />,
};

export const LoadError: Story = {
  render: () => <SeededSection state="error" />,
};
