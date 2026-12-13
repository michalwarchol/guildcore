import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuildMemberList } from '../../api/guilds';
import { currentUserQueryKey } from '../../api/auth';
import { MembersSection } from './MembersSection';

const guildId = 'guild-1';

const list: GuildMemberList = {
  ownerId: 'user-owner',
  canManageMembers: true,
  members: [
    {
      id: 'user-owner',
      username: 'zara',
      displayName: 'Zara Owner',
      avatarUrl: null,
      joinedAt: '2026-01-01T00:00:00.000Z',
      tier: 'administrator',
    },
    {
      id: 'user-ada',
      username: 'ada',
      displayName: 'Ada Member',
      avatarUrl: null,
      joinedAt: '2026-01-02T00:00:00.000Z',
      tier: 'member',
    },
  ],
};

function requestUrl(input: RequestInfo): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

function renderSidebar(
  members: GuildMemberList = list,
  guilds: unknown = null,
): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  document.cookie = 'guildcore.csrf=token-1';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      const url = requestUrl(input);
      if (method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (url.endsWith('/members')) {
        return Response.json(members);
      }
      if (url.endsWith('/api/v1/guilds') && guilds) {
        return Response.json(guilds);
      }
      return Response.json({ message: 'missing' }, { status: 500 });
    }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <MembersSection guildId={guildId} />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('MembersSection', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('hides the menu when the viewer cannot manage members', async () => {
    renderSidebar({ ...list, canManageMembers: false });

    expect(await screen.findByText('Ada Member')).toBeInTheDocument();
    expect(screen.getByText('ada')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions for Ada Member' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions for Zara Owner' }),
    ).not.toBeInTheDocument();
  });

  it('hides the menu on the owner and confirms removal of another member', async () => {
    renderSidebar();

    expect(await screen.findByText('Zara Owner')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions for Zara Owner' }),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for Ada Member' }),
    );
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Remove from guild' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Remove from guild' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/members/user-ada'),
      expect.anything(),
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for Ada Member' }),
    );
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Remove from guild' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove from guild' }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v1/guilds/${guildId}/members/user-ada`),
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  it('drops the guild list entry when the current user removes themself', async () => {
    const queryClient = renderSidebar(
      {
        ...list,
        ownerId: 'user-owner',
        members: [
          list.members[0],
          {
            id: 'user-self',
            username: 'self',
            displayName: 'Self Manager',
            avatarUrl: null,
            joinedAt: '2026-01-03T00:00:00.000Z',
            tier: 'member',
          },
        ],
      },
      [],
    );
    queryClient.setQueryData(currentUserQueryKey, {
      id: 'user-self',
      username: 'self',
      email: 'self@example.com',
      displayName: 'Self Manager',
      avatarUrl: null,
    });
    queryClient.setQueryData(
      ['guilds'],
      [
        {
          id: guildId,
          name: 'Member Guild',
          description: null,
          iconUrl: null,
          ownerId: 'user-owner',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Self Manager' }),
    );
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Remove from guild' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove from guild' }));

    await waitFor(() => {
      expect(queryClient.getQueryData(['guilds'])).toEqual([]);
    });
  });

  it('shows an error when members cannot be loaded', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ message: 'nope' }, { status: 500 })),
    );
    render(
      <QueryClientProvider client={queryClient}>
        <MembersSection guildId={guildId} />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText('Members could not be loaded.'),
    ).toBeInTheDocument();
  });
});
