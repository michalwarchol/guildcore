import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserSettingsPage } from './UserSettingsPage';

const user = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
};

function renderPage(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, networkMode: 'always' } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/app/settings']}>
        <Routes>
          <Route path="/app/settings" element={<UserSettingsPage />} />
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

type Handler = (init?: RequestInit) => Response;

function stubFetch(
  patch: Handler = () => json(user),
): ReturnType<typeof vi.fn> {
  const mock = vi.fn(async (_input: RequestInfo, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      return patch(init);
    }
    return json(user);
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

describe('UserSettingsPage', () => {
  beforeEach(() => {
    document.cookie = 'guildcore.csrf=token-1';
  });

  it('shows the profile and account details', async () => {
    stubFetch();
    renderPage();

    expect(
      await screen.findByRole('textbox', { name: 'Display name' }),
    ).toHaveValue('Rowan Ash');
    expect(screen.getByRole('button', { name: 'Profile' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText('rowan@example.com')).toBeInTheDocument();
    expect(screen.getByText('@rowan')).toBeInTheDocument();
  });

  it('saves a new display name', async () => {
    const fetchMock = stubFetch((init) => {
      const body = init?.body as FormData;
      return json({ ...user, displayName: body.get('displayName') });
    });
    renderPage();

    const input = await screen.findByRole('textbox', { name: 'Display name' });
    fireEvent.change(input, { target: { value: 'Rowan the Bold' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Profile saved.',
    );
    const patchCall = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
    );
    const init = patchCall?.[1] as RequestInit;
    expect(String(patchCall?.[0])).toMatch(/\/api\/v1\/users\/me$/);
    expect((init.body as FormData).get('displayName')).toBe('Rowan the Bold');
    expect((init.body as FormData).has('clearAvatar')).toBe(false);
    expect(screen.getByText('Rowan the Bold')).toBeInTheDocument();
  });

  it('requires a display name', async () => {
    const fetchMock = stubFetch();
    renderPage();

    const input = await screen.findByRole('textbox', { name: 'Display name' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('Enter a display name.'),
    ).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
      ),
    ).toBe(false);
  });

  it('shows a server validation error on the field', async () => {
    stubFetch(() =>
      json(
        {
          message: [
            'displayName must be shorter than or equal to 64 characters',
          ],
        },
        400,
      ),
    );
    renderPage();

    await screen.findByRole('textbox', { name: 'Display name' });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(
        screen.getByRole('textbox', { name: 'Display name' }),
      ).toHaveAttribute('aria-invalid', 'true');
    });
  });

  it('goes back to the app', async () => {
    stubFetch();
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));

    expect(
      await screen.findByRole('heading', { name: 'App home' }),
    ).toBeInTheDocument();
  });

  it('sends a signed-out user to login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ message: 'Unauthorized' }, 401)),
    );
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Sign in' }),
    ).toBeInTheDocument();
  });
});
