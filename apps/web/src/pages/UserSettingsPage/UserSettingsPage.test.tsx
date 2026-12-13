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

function renderPage(path = '/app/settings'): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, networkMode: 'always' } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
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
  mutate: Handler = () => json(user),
): ReturnType<typeof vi.fn> {
  const mock = vi.fn(async (_input: RequestInfo, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') {
      return mutate(init);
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

  describe('security', () => {
    function fillPassword(current: string, next: string, confirm = next): void {
      fireEvent.change(screen.getByLabelText('Current password'), {
        target: { value: current },
      });
      fireEvent.change(screen.getByLabelText('New password'), {
        target: { value: next },
      });
      fireEvent.change(screen.getByLabelText('Confirm new password'), {
        target: { value: confirm },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    }

    it('opens the security tab from the navigation', async () => {
      stubFetch();
      renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'Security' }));

      expect(
        await screen.findByRole('heading', { name: 'Password' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Security' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    });

    it('changes the password and clears the form', async () => {
      const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
      renderPage('/app/settings?tab=security');

      await screen.findByRole('heading', { name: 'Password' });
      fillPassword('password123', 'password456');

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Password changed. Other devices were signed out.',
      );
      const postCall = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
      );
      expect(String(postCall?.[0])).toMatch(/\/api\/v1\/auth\/password$/);
      const body = (postCall?.[1] as RequestInit | undefined)?.body;
      expect(typeof body).toBe('string');
      expect(JSON.parse(body as string)).toEqual({
        currentPassword: 'password123',
        newPassword: 'password456',
      });
      expect(screen.getByLabelText('Current password')).toHaveValue('');
      expect(screen.getByLabelText('New password')).toHaveValue('');
    });

    it('checks the confirmation before sending', async () => {
      const fetchMock = stubFetch();
      renderPage('/app/settings?tab=security');

      await screen.findByRole('heading', { name: 'Password' });
      fillPassword('password123', 'password456', 'password789');

      expect(
        await screen.findByText('Passwords do not match.'),
      ).toBeInTheDocument();
      expect(
        fetchMock.mock.calls.some(
          ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
        ),
      ).toBe(false);
    });

    it('shows a wrong current password on its field', async () => {
      stubFetch(() => json({ message: ['currentPassword is incorrect'] }, 400));
      renderPage('/app/settings?tab=security');

      await screen.findByRole('heading', { name: 'Password' });
      fillPassword('wrong-password', 'password456');

      expect(
        await screen.findByText('Current password is incorrect.'),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Current password')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
    });
  });
});
