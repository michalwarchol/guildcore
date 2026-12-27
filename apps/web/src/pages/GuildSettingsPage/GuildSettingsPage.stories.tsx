import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { currentUserQueryKey, type UserProfile } from '../../api/auth';
import { guildQueryKey, type GuildDetail } from '../../api/guilds';
import {
  guildInvitationsQueryKey,
  type InvitationSummary,
} from '../../api/invitations';
import { GuildSettingsPage } from './GuildSettingsPage';

const guildId = 'ashen-keep';

const owner: UserProfile = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
  primaryGuildId: null,
};

const member: UserProfile = {
  ...owner,
  id: 'user-2',
  username: 'mira',
  displayName: 'Mira Stone',
};

const guild: GuildDetail = {
  id: guildId,
  name: 'Ashen Keep',
  description: 'A hold for the night watch.',
  iconUrl: null,
  ownerId: owner.id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  membership: {
    joinedAt: '2026-01-01T00:00:00.000Z',
    nickname: null,
  },
};

const invitations: InvitationSummary[] = [
  {
    id: 'invite-1',
    createdBy: owner.id,
    createdAt: '2026-12-07T09:00:00.000Z',
    expiresAt: '2026-12-08T09:00:00.000Z',
  },
  {
    id: 'invite-2',
    createdBy: member.id,
    createdAt: '2026-12-06T15:30:00.000Z',
    expiresAt: '2026-12-07T15:30:00.000Z',
  },
];

type PageState = 'owner' | 'empty' | 'member' | 'loading' | 'error';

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
  queryClient.setQueryData(
    currentUserQueryKey,
    state === 'member' ? member : owner,
  );
  if (state === 'error') {
    const query = queryClient.getQueryCache().build(queryClient, {
      queryKey: guildQueryKey(guildId),
    });
    query.setState({
      status: 'error',
      fetchStatus: 'idle',
      data: undefined,
      error: new Error('Guild not found'),
    });
    return queryClient;
  }
  queryClient.setQueryData(guildQueryKey(guildId), guild);
  queryClient.setQueryData(
    guildInvitationsQueryKey(guildId),
    state === 'empty' ? [] : invitations,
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
    if (state !== 'loading' && state !== 'error') {
      return null;
    }
    const original = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      if (!url.includes('/api/v1/')) {
        return original(input, init);
      }
      if (state === 'loading') {
        return new Promise(() => undefined);
      }
      if (url.endsWith('/api/v1/users/me')) {
        return Promise.resolve(Response.json(owner));
      }
      return Promise.resolve(
        Response.json({ message: 'Guild not found' }, { status: 404 }),
      );
    };
    return () => {
      window.fetch = original;
    };
  })[0];

  useEffect(() => {
    return () => {
      restoreFetch?.();
    };
  }, [restoreFetch]);

  return (
    <QueryClientProvider client={client}>
      <GuildSettingsPage guildId={guildId} />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Pages/GuildSettingsPage',
  component: GuildSettingsPage,
  args: {
    guildId,
  },
  render: () => <SeededPage state="owner" />,
} satisfies Meta<typeof GuildSettingsPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OwnerWithInvites: Story = {};

export const OwnerWithNone: Story = {
  render: () => <SeededPage state="empty" />,
};

export const Member: Story = {
  render: () => <SeededPage state="member" />,
};

export const Loading: Story = {
  render: () => <SeededPage state="loading" />,
};

export const LoadError: Story = {
  render: () => <SeededPage state="error" />,
};
