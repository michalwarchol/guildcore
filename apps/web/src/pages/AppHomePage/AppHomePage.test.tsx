import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppHomePage } from './AppHomePage';

const user = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
};

const ashenKeep = {
  id: 'ashen-keep',
  name: 'Ashen Keep',
  description: null,
  iconUrl: null,
  ownerId: user.id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderPage(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, networkMode: 'always' } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AppHomePage />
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

describe('AppHomePage', () => {
  beforeEach(() => {
    document.cookie = 'guildcore.csrf=token-1';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith('/api/v1/guilds') && init?.method === 'POST') {
          const body = init.body as FormData;
          return json(
            {
              ...ashenKeep,
              id: 'night-raid',
              name: body.get('name'),
              description: body.get('description'),
            },
            201,
          );
        }
        if (url.endsWith('/api/v1/guilds')) {
          return json([ashenKeep]);
        }
        if (url.includes('/channels')) {
          return json({ sections: [], channels: [], canManage: false });
        }
        return json(user);
      }),
    );
  });

  it('shows the guild header for the signed-in user', async () => {
    renderPage();

    expect(await screen.findByRole('banner')).toHaveTextContent('Guildcore');
    expect(
      await screen.findByRole('button', { name: 'Current guild: Ashen Keep' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Rowan Ash' }),
    ).toBeInTheDocument();
  });

  it('opens the create guild dialog and selects the created guild', async () => {
    renderPage();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Create a guild' }),
    );
    expect(
      screen.getByRole('dialog', { name: 'Create a guild' }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Guild name'), {
      target: { value: 'Night Raid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create guild' }));

    expect(
      await screen.findByRole('button', { name: 'Current guild: Night Raid' }),
    ).toBeInTheDocument();
    const dialog = document.querySelector('dialog');
    expect(dialog).toBeInstanceOf(HTMLDialogElement);
    if (dialog instanceof HTMLDialogElement) {
      expect(dialog.open).toBe(false);
    }
  });
});
