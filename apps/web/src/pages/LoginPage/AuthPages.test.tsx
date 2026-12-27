import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopBridge, SteamAnswer } from '../../desktop';
import { SignupPage } from '../SignupPage/SignupPage';
import { LoginPage } from './LoginPage';

const user = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
};

function renderAuth(path: string): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/app" element={<AppDestination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function AppDestination(): React.JSX.Element {
  const location = useLocation();
  return <h1>{`App home ${location.search}`}</h1>;
}

describe('auth forms', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('keeps an invalid sign-in on the page and focuses email', async () => {
    renderAuth('/login');

    screen.getByRole('button', { name: 'Sign in' }).click();

    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toHaveFocus();
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps an invalid sign-up on the page and focuses email', async () => {
    renderAuth('/signup');

    screen.getByRole('button', { name: 'Create account' }).click();

    await waitFor(() => {
      expect(screen.getByLabelText('Email')).toHaveFocus();
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('switches from sign-in to create account', async () => {
    renderAuth('/login');

    screen.getByRole('link', { name: 'Create account' }).click();

    expect(
      await screen.findByRole('heading', { name: 'Create account' }),
    ).toBeInTheDocument();
  });

  it('keeps the invite token on the sign-in and sign-up links', () => {
    renderAuth('/login?inviteToken=invite-token');

    expect(
      screen.getByRole('link', { name: 'Create account' }),
    ).toHaveAttribute('href', '/signup?inviteToken=invite-token');
  });

  it('returns a signed-in invite to the app with the token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(user)),
    );
    renderAuth('/login?inviteToken=invite-token');

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'rowan@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', {
        name: 'App home ?inviteToken=invite-token',
      }),
    ).toBeInTheDocument();
  });

  it('returns a new account to the invited app', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(user)),
    );
    renderAuth('/signup?inviteToken=invite-token');

    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?inviteToken=invite-token',
    );
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'rowan@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Username'), {
      target: { value: 'rowan' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByRole('heading', {
        name: 'App home ?inviteToken=invite-token',
      }),
    ).toBeInTheDocument();
  });

  it('starts signing in with Steam and keeps the invite token', async () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      assign,
    } as unknown as Location);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          redirectUrl: 'https://steamcommunity.com/openid/login',
        }),
      ),
    );
    renderAuth('/login?inviteToken=invite-token');

    fireEvent.click(
      screen.getByRole('button', { name: 'Sign in through Steam' }),
    );

    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith(
        'https://steamcommunity.com/openid/login',
      );
    });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/auth\/steam\/login$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ inviteToken: 'invite-token' }),
      }),
    );
  });

  describe('in the desktop app', () => {
    const attempt = { codeChallenge: 'challenge', port: 50000, state: 'state' };
    const steamUrl = 'https://steamcommunity.com/openid/login';

    function stubDesktop(answers: (SteamAnswer | 'waiting')[]) {
      const bridge: DesktopBridge = {
        beginSteam: vi.fn(async () => attempt),
        openSteam: vi.fn(() => {
          const answer = answers.shift() ?? 'waiting';
          return answer === 'waiting'
            ? new Promise<SteamAnswer>(() => undefined)
            : Promise.resolve(answer);
        }),
        watchKey: vi.fn(() => () => undefined),
        canWatchKey: vi.fn(async () => true),
        keyReach: 'everywhere',
      };
      vi.stubGlobal('guildcoreDesktop', bridge);
      return bridge;
    }

    function stubApi(outcome: string) {
      const mock = vi.fn(async (input: string, _init?: RequestInit) => {
        if (input.endsWith('/start')) {
          return Response.json({ redirectUrl: steamUrl });
        }
        return Response.json(input.endsWith('/complete') ? { outcome } : user);
      });
      vi.stubGlobal('fetch', mock);
      return mock;
    }

    function clickSteam(): void {
      fireEvent.click(
        screen.getByRole('button', { name: 'Sign in through Steam' }),
      );
    }

    afterEach(() => vi.unstubAllGlobals());

    it('signs in through the system browser and keeps the invite token', async () => {
      const bridge = stubDesktop([{ code: 'code', codeVerifier: 'verifier' }]);
      const fetchMock = stubApi('signed_in');
      renderAuth('/login?inviteToken=invite-token');

      clickSteam();

      expect(
        await screen.findByRole('heading', {
          name: 'App home ?inviteToken=invite-token',
        }),
      ).toBeInTheDocument();
      expect(bridge.openSteam).toHaveBeenCalledWith(steamUrl);
      expect(
        fetchMock.mock.calls.map(([url, init]) => [
          new URL(url).pathname,
          init?.body,
        ]),
      ).toEqual([
        ['/api/v1/auth/steam/desktop/start', JSON.stringify(attempt)],
        [
          '/api/v1/auth/steam/desktop/complete',
          JSON.stringify({ code: 'code', codeVerifier: 'verifier' }),
        ],
        ['/api/v1/users/me', undefined],
      ]);
    });

    it('can start again while Steam is open in the browser', async () => {
      const bridge = stubDesktop(['waiting', { outcome: 'cancelled' }]);
      stubApi('signed_in');
      renderAuth('/login');

      clickSteam();
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Finish signing in to Steam in your browser.',
      );
      await waitFor(() => expect(bridge.openSteam).toHaveBeenCalledTimes(1));
      clickSteam();

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Signing in with Steam was cancelled.',
      );
      expect(bridge.beginSteam).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('explains an unlinked Steam account', async () => {
      stubDesktop([{ code: 'code', codeVerifier: 'verifier' }]);
      stubApi('not_linked');
      renderAuth('/login');

      clickSteam();

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No Guildcore account is connected to this Steam account.',
      );
    });
  });

  it('explains that a Steam account is not connected to any account', () => {
    renderAuth('/login?steam=not_linked');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No Guildcore account is connected to this Steam account.',
    );
  });
});
