import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserSettingsPage } from './UserSettingsPage';
import {
  PREFERENCES_KEY,
  defaultPreferences,
  getPreferences,
  reloadPreferences,
} from '../../preferences/preferences';
import { deny, installFakeMicrophone } from '../../test/fake-microphone';
import {
  chooseMicrophone,
  getMicrophoneChoice,
} from '../../voice/microphone-choice';

const user = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
  primaryGuildId: null,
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
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function LocationProbe(): React.JSX.Element {
  const location = useLocation();
  return <span data-testid="location">{location.search}</span>;
}

/** Hidden panels stay mounted, and label queries would find their fields. */
function visiblePanel(): ReturnType<typeof within> {
  return within(screen.getByRole('tabpanel'));
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

const sessions = [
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
  {
    id: 'session-phone',
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    ip: '198.51.100.4',
    createdAt: '2026-12-05T08:00:00.000Z',
    lastSeenAt: '2026-12-12T21:30:00.000Z',
    expiresAt: '2026-12-19T08:00:00.000Z',
    current: false,
  },
];

const activity = [
  {
    id: 'event-2',
    action: 'login_failure',
    ip: '192.0.2.9',
    createdAt: '2026-12-12T22:00:00.000Z',
  },
  {
    id: 'event-1',
    action: 'login_success',
    ip: '203.0.113.7',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
];

type Handler = (init?: RequestInit, url?: string) => Response;

const linkedSteam = {
  linked: true,
  steamId: '76561197960287930',
  personaName: 'rowan_ash',
  avatarUrl: null,
  profileUrl: 'https://steamcommunity.com/id/rowan_ash/',
  visibility: 'public',
  showOnProfile: true,
  linkedAt: '2026-12-01T10:00:00.000Z',
  lastSyncedAt: '2026-12-20T09:55:00.000Z',
};

let steamIntegration: unknown = { linked: false };
let voiceSettings: { inputMode: string; voiceKey: string | null } = {
  inputMode: 'voice_activity',
  voiceKey: null,
};

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

function stubFetch(
  mutate: Handler = () => json(user),
  guilds: unknown[] = [],
): ReturnType<typeof vi.fn> {
  const mock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
    const url = requestUrl(input);
    if (init?.method && init.method !== 'GET') {
      return mutate(init, url);
    }
    if (url.endsWith('/api/v1/auth/sessions')) {
      return json(sessions);
    }
    if (url.endsWith('/api/v1/auth/activity')) {
      return json(activity);
    }
    if (url.endsWith('/api/v1/guilds')) {
      return json(guilds);
    }
    if (url.endsWith('/api/v1/integrations/steam')) {
      return json(steamIntegration);
    }
    if (url.endsWith('/api/v1/voice/settings')) {
      return json(voiceSettings);
    }
    return json(user);
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

describe('UserSettingsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = 'guildcore.csrf=token-1';
    steamIntegration = { linked: false };
    voiceSettings = { inputMode: 'voice_activity', voiceKey: null };
  });

  it('shows the profile', async () => {
    stubFetch();
    renderPage();

    expect(
      await screen.findByRole('textbox', { name: 'Display name' }),
    ).toHaveValue('Rowan Ash');
    expect(screen.getByRole('tab', { name: 'Profile' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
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

  describe('primary guild', () => {
    const guilds = ['Ashen Keep', 'Northwatch'].map((name) => ({
      id: name,
      name,
      description: null,
      iconUrl: null,
      ownerId: 'user-2',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));

    it('cannot be chosen without a guild', async () => {
      stubFetch();
      renderPage();

      expect(
        await screen.findByRole('button', {
          name: 'Primary guild: No guilds yet',
        }),
      ).toBeDisabled();
    });

    it('is chosen and saved with the profile', async () => {
      const fetchMock = stubFetch((init) => {
        const body = init?.body as FormData;
        return json({ ...user, primaryGuildId: body.get('primaryGuildId') });
      }, guilds);
      renderPage();

      fireEvent.click(
        await screen.findByRole('button', { name: 'Primary guild: Not set' }),
      );
      fireEvent.click(screen.getByRole('option', { name: 'Northwatch' }));
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
      const saved = screen.getByRole('button', {
        name: 'Primary guild: Northwatch',
      });
      fireEvent.click(saved);
      expect(
        screen.queryByRole('option', { name: 'Not set' }),
      ).not.toBeInTheDocument();

      // Saving again without a change leaves the guild out.
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      const patches = () =>
        fetchMock.mock.calls
          .map(([, init]) => init as RequestInit | undefined)
          .filter((init) => init?.method === 'PATCH')
          .map((init) => init?.body as FormData);
      await waitFor(() => expect(patches()).toHaveLength(2));
      expect(patches()[0].get('primaryGuildId')).toBe('Northwatch');
      expect(patches()[1].has('primaryGuildId')).toBe(false);
    });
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

  describe('tabs', () => {
    it('hides every panel but the active one', async () => {
      stubFetch();
      renderPage('/app/settings?tab=security');
      await screen.findByRole('heading', { name: 'Password' });

      const panels = screen.getAllByRole('tabpanel', { hidden: true });
      expect(panels).toHaveLength(5);
      expect(panels.filter((panel) => !panel.hidden)).toEqual([
        screen.getByRole('tabpanel', { name: 'Security' }),
      ]);
      for (const tab of screen.getAllByRole('tab')) {
        expect(
          document.getElementById(tab.getAttribute('aria-controls') ?? ''),
        ).toHaveAttribute('aria-labelledby', tab.id);
      }
    });

    it('moves between tabs with the arrow keys', async () => {
      stubFetch();
      renderPage();
      await screen.findByRole('heading', { name: 'Profile' });
      const profile = screen.getByRole('tab', { name: 'Profile' });
      profile.focus();

      fireEvent.keyDown(profile, { key: 'ArrowDown' });

      expect(screen.getByRole('tab', { name: 'Security' })).toHaveFocus();
      expect(screen.getByRole('tabpanel', { name: 'Security' })).toBeVisible();
      expect(screen.getByTestId('location')).toHaveTextContent('?tab=security');
    });

    it('keeps a half-filled form while another tab is open', async () => {
      stubFetch();
      renderPage();
      const input = await screen.findByRole('textbox', {
        name: 'Display name',
      });
      fireEvent.change(input, { target: { value: 'Rowan the Bold' } });

      fireEvent.click(screen.getByRole('tab', { name: 'Voice' }));
      expect(
        screen.queryByRole('textbox', { name: 'Display name' }),
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('tab', { name: 'Profile' }));

      expect(screen.getByRole('textbox', { name: 'Display name' })).toHaveValue(
        'Rowan the Bold',
      );
    });
  });

  describe('security', () => {
    function fillPassword(current: string, next: string, confirm = next): void {
      fireEvent.change(visiblePanel().getByLabelText('Current password'), {
        target: { value: current },
      });
      fireEvent.change(visiblePanel().getByLabelText('New password'), {
        target: { value: next },
      });
      fireEvent.change(visiblePanel().getByLabelText('Confirm new password'), {
        target: { value: confirm },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    }

    it('opens the security tab from the navigation', async () => {
      stubFetch();
      renderPage();

      fireEvent.click(await screen.findByRole('tab', { name: 'Security' }));

      expect(
        await screen.findByRole('heading', { name: 'Password' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Security' })).toHaveAttribute(
        'aria-selected',
        'true',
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
      expect(visiblePanel().getByLabelText('Current password')).toHaveValue('');
      expect(visiblePanel().getByLabelText('New password')).toHaveValue('');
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
      expect(visiblePanel().getByLabelText('Current password')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
    });

    it('lists sessions and recent activity', async () => {
      stubFetch();
      renderPage('/app/settings?tab=security');

      expect(await screen.findByText('Firefox on Linux')).toBeInTheDocument();
      expect(screen.getByText('This device')).toBeInTheDocument();
      expect(screen.getByText('Safari on iOS')).toBeInTheDocument();
      expect(
        screen.getAllByRole('button', { name: /^Sign out .*, last active/ }),
      ).toHaveLength(1);
      expect(
        await screen.findByText('Failed sign-in attempt'),
      ).toBeInTheDocument();
      expect(screen.getByText('Signed in')).toBeInTheDocument();
    });

    it('signs out another session', async () => {
      const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
      renderPage('/app/settings?tab=security');

      fireEvent.click(
        await screen.findByRole('button', { name: /^Sign out Safari on iOS/ }),
      );

      await waitFor(() => {
        expect(screen.queryByText('Safari on iOS')).not.toBeInTheDocument();
      });
      const deleteCall = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === 'DELETE',
      );
      expect(String(deleteCall?.[0])).toMatch(
        /\/api\/v1\/auth\/sessions\/session-phone$/,
      );
    });

    it('signs out all other sessions', async () => {
      const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
      renderPage('/app/settings?tab=security');

      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Sign out all other sessions',
        }),
      );

      await waitFor(() => {
        expect(screen.queryByText('Safari on iOS')).not.toBeInTheDocument();
      });
      expect(screen.getByText('Firefox on Linux')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Sign out all other sessions' }),
      ).not.toBeInTheDocument();
      const deleteCall = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === 'DELETE',
      );
      expect(String(deleteCall?.[0])).toMatch(/\/api\/v1\/auth\/sessions$/);
    });

    it('reports a session that could not be signed out', async () => {
      stubFetch(() => json({ message: 'Session not found' }, 404));
      renderPage('/app/settings?tab=security');

      fireEvent.click(
        await screen.findByRole('button', { name: /^Sign out Safari on iOS/ }),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This session could not be signed out.',
      );
    });
  });

  describe('account', () => {
    const ownedGuild = {
      id: 'ashen-keep',
      name: 'Ashen Keep',
      description: null,
      iconUrl: null,
      ownerId: user.id,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    function requestTo(
      fetchMock: ReturnType<typeof vi.fn>,
      method: string,
    ): [string, RequestInit] | undefined {
      const call = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === method,
      );
      return call ? [String(call[0]), call[1] as RequestInit] : undefined;
    }

    it('changes the email after confirming the password', async () => {
      const fetchMock = stubFetch(() =>
        json({ ...user, email: 'rowan@guild.example' }),
      );
      renderPage('/app/settings?tab=account');

      const email = await screen.findByRole('textbox', { name: 'Email' });
      expect(email).toHaveValue('rowan@example.com');
      fireEvent.change(email, { target: { value: 'Rowan@Guild.example' } });
      fireEvent.change(
        visiblePanel().getAllByLabelText('Current password')[0],
        {
          target: { value: 'password123' },
        },
      );
      fireEvent.click(screen.getByRole('button', { name: 'Change email' }));

      expect(await screen.findByText('Email changed.')).toBeInTheDocument();
      const [url, init] = requestTo(fetchMock, 'PATCH') ?? [];
      expect(url).toMatch(/\/api\/v1\/users\/me\/email$/);
      expect(JSON.parse(init?.body as string)).toEqual({
        email: 'rowan@guild.example',
        currentPassword: 'password123',
      });
    });

    it('explains a taken username', async () => {
      stubFetch(() => json({ message: 'Username is already taken' }, 409));
      renderPage('/app/settings?tab=account');

      fireEvent.change(
        await screen.findByRole('textbox', { name: 'Username' }),
        { target: { value: 'mira' } },
      );
      fireEvent.change(
        visiblePanel().getAllByLabelText('Current password')[1],
        {
          target: { value: 'password123' },
        },
      );
      fireEvent.click(screen.getByRole('button', { name: 'Change username' }));

      expect(
        await screen.findByText('This username is taken.'),
      ).toBeInTheDocument();
    });

    it('starts connecting Steam from the Integrations section', async () => {
      const fetchMock = stubFetch(() =>
        json({ redirectUrl: 'https://steamcommunity.com/openid/login?x=1' }),
      );
      const assign = vi.fn();
      vi.spyOn(window, 'location', 'get').mockReturnValue({
        assign,
      } as unknown as Location);
      renderPage('/app/settings?tab=account');

      expect(
        await screen.findByRole('heading', { name: 'Integrations' }),
      ).toBeInTheDocument();
      fireEvent.click(
        await screen.findByRole('button', { name: 'Connect Steam' }),
      );

      await waitFor(() => {
        expect(assign).toHaveBeenCalledWith(
          'https://steamcommunity.com/openid/login?x=1',
        );
      });
      const [url, init] = requestTo(fetchMock, 'POST') ?? [];
      expect(url).toMatch(/\/api\/v1\/integrations\/steam\/link$/);
      expect(new Headers(init?.headers).get('X-CSRF-Token')).toBe('token-1');
      expect(
        screen.getByRole('button', { name: 'Opening Steam' }),
      ).toBeDisabled();
    });

    it('connects Steam through the system browser in the desktop app', async () => {
      const fetchMock = stubFetch((_init, url) => {
        if (url?.endsWith('/start')) {
          return json({
            redirectUrl: 'https://steamcommunity.com/openid/login?x=1',
          });
        }
        steamIntegration = linkedSteam;
        return json({ outcome: 'linked' });
      });
      window.guildcoreDesktop = {
        beginSteam: vi.fn(async () => ({
          codeChallenge: 'challenge',
          port: 50000,
          state: 'state',
        })),
        openSteam: vi.fn(async () => ({
          code: 'code',
          codeVerifier: 'verifier',
        })),
        watchKey: vi.fn(() => () => undefined),
        canWatchKey: vi.fn(async () => true),
        keyReach: 'everywhere',
      };
      try {
        renderPage('/app/settings?tab=account');
        fireEvent.click(
          await screen.findByRole('button', { name: 'Connect Steam' }),
        );

        expect(await screen.findByText('Steam connected.')).toBeInTheDocument();
        expect(
          await screen.findByRole('button', { name: 'Disconnect Steam' }),
        ).toBeInTheDocument();
      } finally {
        delete window.guildcoreDesktop;
      }
      expect(
        fetchMock.mock.calls
          .filter(([, init]) => init?.method === 'POST')
          .map(([url]) => new URL(url).pathname),
      ).toEqual([
        '/api/v1/integrations/steam/desktop/start',
        '/api/v1/integrations/steam/desktop/complete',
      ]);
    });

    it('reports the Steam outcome once and clears it from the address', async () => {
      stubFetch();
      renderPage('/app/settings?tab=account&steam=already_linked');

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This Steam account is already connected to another Guildcore account.',
      );
      await waitFor(() => {
        expect(screen.getByTestId('location')).toHaveTextContent(
          '?tab=account',
        );
      });
      expect(screen.getByTestId('location')).not.toHaveTextContent('steam=');
    });

    it('shows a connected Steam account and hides it from members', async () => {
      steamIntegration = linkedSteam;
      const fetchMock = stubFetch(() =>
        json({ ...linkedSteam, showOnProfile: false }),
      );
      renderPage('/app/settings?tab=account');

      expect(await screen.findByText('rowan_ash')).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('checkbox', { name: 'Show on my profile' }),
      );

      await waitFor(() => {
        expect(
          screen.getByRole('checkbox', { name: 'Show on my profile' }),
        ).not.toBeChecked();
      });
      const [url, init] = requestTo(fetchMock, 'PATCH') ?? [];
      expect(url).toMatch(/\/api\/v1\/integrations\/steam$/);
      expect(JSON.parse(init?.body as string)).toEqual({
        showOnProfile: false,
      });
    });

    it('disconnects Steam after the password', async () => {
      steamIntegration = linkedSteam;
      const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
      renderPage('/app/settings?tab=account');

      fireEvent.click(
        await screen.findByRole('button', { name: 'Disconnect Steam' }),
      );
      const dialog = screen.getByRole('dialog', { name: 'Disconnect Steam' });
      fireEvent.change(within(dialog).getByLabelText('Current password'), {
        target: { value: 'password123' },
      });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Disconnect' }),
      );

      expect(
        await screen.findByText('Steam disconnected.'),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Connect Steam' }),
      ).toBeInTheDocument();
      const [url, init] = requestTo(fetchMock, 'DELETE') ?? [];
      expect(url).toMatch(/\/api\/v1\/integrations\/steam$/);
      expect(JSON.parse(init?.body as string)).toEqual({
        currentPassword: 'password123',
      });
    });

    it('blocks deletion while the user owns guilds', async () => {
      stubFetch(undefined, [ownedGuild]);
      renderPage('/app/settings?tab=account');

      expect(
        await screen.findByText(
          'You own Ashen Keep. Delete that guild before deleting your account.',
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Delete account' }),
      ).toBeDisabled();
    });

    it('deletes the account after typing the username and password', async () => {
      const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
      renderPage('/app/settings?tab=account');

      const open = await screen.findByRole('button', {
        name: 'Delete account',
      });
      await waitFor(() => expect(open).toBeEnabled());
      fireEvent.click(open);
      const dialog = await screen.findByRole('dialog');
      const confirm = within(dialog).getByRole('button', {
        name: 'Delete my account',
      });
      expect(confirm).toBeDisabled();
      fireEvent.change(within(dialog).getByLabelText('Username'), {
        target: { value: 'rowan' },
      });
      fireEvent.change(within(dialog).getByLabelText('Current password'), {
        target: { value: 'password123' },
      });
      fireEvent.click(confirm);

      expect(
        await screen.findByRole('heading', { name: 'Sign in' }),
      ).toBeInTheDocument();
      const [url, init] = requestTo(fetchMock, 'DELETE') ?? [];
      expect(url).toMatch(/\/api\/v1\/users\/me$/);
      expect(JSON.parse(init?.body as string)).toEqual({
        currentPassword: 'password123',
      });
    });
  });

  describe('voice', () => {
    /** A server that stores what it is sent. */
    function save(init?: RequestInit): Response {
      voiceSettings = JSON.parse(init?.body as string);
      return json(voiceSettings);
    }

    it('comes before Appearance', () => {
      stubFetch();
      renderPage();
      const list = screen.getByRole('tablist', { name: 'Settings sections' });
      expect(
        within(list)
          .getAllByRole('tab')
          .map((tab) => tab.textContent),
      ).toEqual(['Profile', 'Security', 'Account', 'Voice', 'Appearance']);
    });

    it('saves push-to-talk and its key, and keeps the key when switching back', async () => {
      stubFetch(save);
      renderPage('/app/settings?tab=voice');

      const pushToTalk = await screen.findByRole('radio', {
        name: 'Push-to-talk',
      });
      expect(
        screen.getByRole('radio', { name: 'Voice activity' }),
      ).toBeChecked();
      expect(screen.queryByText('Push-to-talk key')).not.toBeInTheDocument();

      fireEvent.click(pushToTalk);
      const key = await screen.findByRole('button', {
        name: 'Push-to-talk key: Set a key',
      });
      fireEvent.click(key);
      fireEvent.keyDown(key, { code: 'KeyV' });
      expect(
        await screen.findByRole('button', { name: 'Push-to-talk key: V' }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(voiceSettings).toEqual({
          inputMode: 'push_to_talk',
          voiceKey: 'KeyV',
        }),
      );

      fireEvent.click(screen.getByRole('radio', { name: 'Voice activity' }));
      await waitFor(() =>
        expect(voiceSettings).toEqual({
          inputMode: 'voice_activity',
          voiceKey: 'KeyV',
        }),
      );
      expect(screen.queryByText('Push-to-talk key')).not.toBeInTheDocument();
    });

    it.each([
      [undefined, 'Works while Guildcore is focused, also while you type.'],
      ['everywhere', 'Works in other apps too, also while you type.'],
      ['with-permission', /allowed under Accessibility/],
      ['x11-apps', /Wayland hides keys/],
    ])(
      'says where the key works when it reaches %s',
      async (keyReach, text) => {
        vi.stubGlobal(
          'guildcoreDesktop',
          keyReach && { keyReach, canWatchKey: async () => true },
        );
        voiceSettings = { inputMode: 'push_to_talk', voiceKey: 'KeyV' };
        stubFetch(save);
        renderPage('/app/settings?tab=voice');
        expect(await screen.findByText(text)).toBeInTheDocument();
      },
    );

    it('says when a key works only in the app, until another is chosen', async () => {
      vi.stubGlobal('guildcoreDesktop', {
        keyReach: 'x11-apps',
        canWatchKey: async (code: string) => code !== 'ArrowLeft',
      });
      voiceSettings = { inputMode: 'push_to_talk', voiceKey: 'ArrowLeft' };
      stubFetch(save);
      renderPage('/app/settings?tab=voice');
      expect(
        await screen.findByText(/^This key works only while Guildcore/),
      ).toBeInTheDocument();

      const key = screen.getByRole('button', { name: /^Push-to-talk key/ });
      fireEvent.click(key);
      fireEvent.keyDown(key, { code: 'F8' });
      expect(await screen.findByText(/Wayland hides keys/)).toBeInTheDocument();
      expect(screen.queryByText(/^This key works only/)).toBeNull();
    });

    it('goes back to the stored settings when saving fails', async () => {
      stubFetch(() => json({ message: 'no' }, 500));
      renderPage('/app/settings?tab=voice');
      fireEvent.click(
        await screen.findByRole('radio', { name: 'Push-to-talk' }),
      );
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Voice settings could not be saved. Try again.',
      );
      expect(
        screen.getByRole('radio', { name: 'Voice activity' }),
      ).toBeChecked();
    });
  });

  describe('microphone', () => {
    afterEach(() => {
      act(() => chooseMicrophone(null));
      Reflect.deleteProperty(navigator, 'mediaDevices');
      vi.unstubAllGlobals();
    });

    it('asks for access only on a click and saves the choice here', async () => {
      const fake = installFakeMicrophone();
      stubFetch();
      renderPage('/app/settings?tab=voice');
      const allow = await screen.findByRole('button', {
        name: 'Allow microphone',
      });
      expect(fake.getUserMedia).not.toHaveBeenCalled();

      fireEvent.click(allow);
      await waitFor(() => expect(allow).not.toBeInTheDocument());
      fireEvent.click(
        screen.getByRole('button', { name: 'Microphone: Default' }),
      );
      fireEvent.click(screen.getByRole('option', { name: 'Webcam' }));
      expect(
        screen.getByRole('button', { name: 'Microphone: Webcam' }),
      ).toBeInTheDocument();
      expect(getMicrophoneChoice()?.deviceId).toBe('webcam');
    });

    it('tests the microphone without sending anything', async () => {
      const fake = installFakeMicrophone();
      const fetched = stubFetch();
      renderPage('/app/settings?tab=voice');
      await screen.findByRole('radio', { name: 'Push-to-talk' });
      const before = fetched.mock.calls.length;

      fireEvent.click(screen.getByRole('button', { name: 'Test' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Finish' }));
      expect(
        await screen.findByText('Playing your recording.'),
      ).toBeInTheDocument();
      act(() => fake.players[0].onended?.());
      expect(
        screen.getByRole('button', { name: 'Play again' }),
      ).toBeInTheDocument();
      expect(fetched).toHaveBeenCalledTimes(before);
    });

    it('stops the test and drops it when the user leaves the tab', async () => {
      const fake = installFakeMicrophone();
      stubFetch();
      renderPage('/app/settings?tab=voice');
      fireEvent.click(await screen.findByRole('button', { name: 'Test' }));
      await screen.findByRole('button', { name: 'Finish' });

      fireEvent.click(screen.getByRole('tab', { name: 'Profile' }));

      expect(fake.recorders[0].state).toBe('inactive');
      expect(fake.tracks.at(-1)?.stop).toHaveBeenCalled();
      await act(async () => undefined);
      expect(fake.players).toHaveLength(0);
      fireEvent.click(screen.getByRole('tab', { name: 'Voice' }));
      expect(screen.getByRole('button', { name: 'Test' })).toBeInTheDocument();
    });

    it('drops the message of a failed test once access is allowed', async () => {
      const fake = installFakeMicrophone();
      fake.getUserMedia.mockRejectedValueOnce(deny('NotAllowedError'));
      stubFetch();
      renderPage('/app/settings?tab=voice');
      fireEvent.click(await screen.findByRole('button', { name: 'Test' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Your microphone is blocked.',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Allow microphone' }));
      await waitFor(() =>
        expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
      );
    });
  });

  describe('appearance', () => {
    afterEach(() => {
      localStorage.clear();
      reloadPreferences();
    });

    function chooseOption(trigger: string, option: string): void {
      fireEvent.click(screen.getByRole('button', { name: trigger }));
      fireEvent.click(screen.getByRole('option', { name: option }));
    }

    it('saves preferences on this device and applies them', async () => {
      stubFetch();
      renderPage('/app/settings?tab=appearance');

      await screen.findByRole('heading', { name: 'Appearance' });
      const reset = screen.getByRole('button', { name: 'Reset to defaults' });
      expect(reset).toBeDisabled();

      chooseOption('Time format: Follow system', '24-hour (20:05)');
      chooseOption('Message density: Comfortable', 'Compact');
      chooseOption('Motion: Follow system', 'Reduce motion');

      expect(
        screen.getByRole('button', { name: 'Time format: 24-hour (20:05)' }),
      ).toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? '{}')).toEqual(
        { timeFormat: '24h', density: 'compact', motion: 'reduce' },
      );
      expect(document.documentElement.dataset.density).toBe('compact');
      expect(document.documentElement.dataset.motion).toBe('reduce');

      fireEvent.click(reset);
      expect(getPreferences()).toEqual(defaultPreferences);
      expect(document.documentElement.dataset.motion).toBeUndefined();
      expect(reset).toBeDisabled();
    });
  });
});
