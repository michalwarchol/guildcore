import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GuildSettingsPage } from './GuildSettingsPage';

const user = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
};

const guild = {
  id: 'ashen-keep',
  name: 'Ashen Keep',
  description: 'A hold for the night watch.',
  iconUrl: null,
  ownerId: user.id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  membership: {
    joinedAt: '2026-01-01T00:00:00.000Z',
    nickname: null,
  },
};

const invitation = {
  id: 'invite-1',
  createdBy: user.id,
  createdAt: '2026-12-07T09:00:00.000Z',
  expiresAt: '2026-12-08T09:00:00.000Z',
};

function renderPage(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, networkMode: 'always' } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/app/guilds/ashen-keep/settings']}>
        <Routes>
          <Route
            path="/app/guilds/:guildId/settings"
            element={<GuildSettingsPage />}
          />
          <Route path="/app" element={<h1>App home</h1>} />
          <Route path="/login" element={<h1>Sign in</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

function requestUrl(input: RequestInfo): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

function stubFetch(ownerId = user.id): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = requestUrl(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/api/v1/users/me')) {
        return json(user);
      }
      if (url.includes('/invitations')) {
        if (method === 'DELETE') {
          return new Response(null, { status: 204 });
        }
        return json([invitation]);
      }
      if (url.endsWith('/api/v1/guilds/ashen-keep')) {
        if (method === 'PATCH') {
          const body = init?.body as FormData;
          return json({
            ...guild,
            ownerId,
            name: body.get('name'),
            description: body.get('description') || null,
          });
        }
        if (method === 'DELETE') {
          return new Response(null, { status: 204 });
        }
        return json({ ...guild, ownerId });
      }
      return json({ message: 'Not found' }, 404);
    }),
  );
}

describe('GuildSettingsPage', () => {
  beforeEach(() => {
    document.cookie = 'guildcore.csrf=token-1';
    stubFetch();
  });

  it('saves overview changes with a patch', async () => {
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Settings of Ashen Keep' }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Guild name'), {
      target: { value: 'Night Raid' },
    });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/guilds/ashen-keep'),
        expect.objectContaining({ method: 'PATCH' }),
      );
    });
    const patchCall = vi
      .mocked(fetch)
      .mock.calls.find((call) => call[1]?.method === 'PATCH');
    const body = patchCall?.[1]?.body as FormData;
    expect(body.get('name')).toBe('Night Raid');
    expect(body.get('description')).toBe('');
  });

  it('revokes an active invitation', async () => {
    renderPage();

    fireEvent.click(
      await screen.findByRole('button', {
        name: /Revoke invitation created/,
      }),
    );

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining(
          '/api/v1/guilds/ashen-keep/invitations/invite-1',
        ),
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
    expect(
      await screen.findByText('No active invitations.'),
    ).toBeInTheDocument();
  });

  it('deletes the guild after confirmation', async () => {
    renderPage();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete this guild' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete this guild' });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete this guild' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'App home' }),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/guilds/ashen-keep'),
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('hides the danger zone from a member who is not the owner', async () => {
    stubFetch('owner-2');
    renderPage();

    expect(
      await screen.findByText('Only the owner can change these details.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Guild name')).toBeDisabled();
    expect(
      screen.queryByRole('heading', { name: 'Danger zone' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Save changes' }),
    ).not.toBeInTheDocument();
  });
});
