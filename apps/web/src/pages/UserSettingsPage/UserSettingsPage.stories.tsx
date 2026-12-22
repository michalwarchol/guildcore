import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { currentUserQueryKey, type UserProfile } from '../../api/auth';
import type { AuthActivity, SessionSummary } from '../../api/sessions';
import { UserSettingsPage } from './UserSettingsPage';

const user: UserProfile = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
};

const storySessions: SessionSummary[] = [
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
];

const storyActivity: AuthActivity[] = [
  {
    id: 'event-1',
    action: 'login_success',
    ip: '203.0.113.7',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
];

type PageState = 'loaded' | 'withAvatar' | 'loading' | 'error';

function storyClient(state: PageState): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
    },
  });
  if (state === 'loading') {
    return queryClient;
  }
  if (state === 'error') {
    const query = queryClient.getQueryCache().build(queryClient, {
      queryKey: currentUserQueryKey,
    });
    query.setState({
      status: 'error',
      fetchStatus: 'idle',
      data: undefined,
      error: new Error('Server unavailable'),
    });
    return queryClient;
  }
  queryClient.setQueryData(
    currentUserQueryKey,
    state === 'withAvatar'
      ? { ...user, avatarUrl: 'https://i.pravatar.cc/150?img=12' }
      : user,
  );
  return queryClient;
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

function SeededPage({ state }: { state: PageState }): React.JSX.Element {
  const [client] = useState(() => storyClient(state));
  const restoreFetch = useState(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (!url.includes('/api/v1/')) {
        return original(input, init);
      }
      if (state === 'loading') {
        return new Promise(() => undefined);
      }
      if (url.endsWith('/api/v1/auth/sessions')) {
        return Response.json(storySessions);
      }
      if (url.endsWith('/api/v1/auth/activity')) {
        return Response.json(storyActivity);
      }
      if (url.endsWith('/api/v1/guilds')) {
        return Response.json([]);
      }
      if (url.endsWith('/api/v1/integrations/steam')) {
        return Response.json({ linked: false });
      }
      if (url.endsWith('/api/v1/voice/settings')) {
        return typeof init?.body === 'string'
          ? Response.json(JSON.parse(init.body))
          : Response.json({ inputMode: 'push_to_talk', voiceKey: 'KeyV' });
      }
      if (init?.method === 'PATCH' && init.body instanceof FormData) {
        const displayName = init.body.get('displayName');
        return Response.json({
          ...user,
          displayName: typeof displayName === 'string' ? displayName : '',
        });
      }
      return Response.json(user);
    };
    return () => {
      window.fetch = original;
    };
  })[0];

  useEffect(() => {
    return () => {
      restoreFetch();
    };
  }, [restoreFetch]);

  return (
    <QueryClientProvider client={client}>
      <UserSettingsPage />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Pages/UserSettingsPage',
  component: UserSettingsPage,
  render: () => <SeededPage state="loaded" />,
} satisfies Meta<typeof UserSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Profile: Story = {};

export const WithAvatar: Story = {
  render: () => <SeededPage state="withAvatar" />,
};

export const Loading: Story = {
  render: () => <SeededPage state="loading" />,
};

export const LoadError: Story = {
  render: () => <SeededPage state="error" />,
};
