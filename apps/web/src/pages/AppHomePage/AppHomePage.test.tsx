import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppHomePage } from './AppHomePage';

vi.mock('../../realtime/messages-socket', () => ({
  retainMessagesSocket: () => ({
    connected: false,
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  }),
  releaseMessagesSocket: vi.fn(),
}));

const user = {
  id: 'user-1',
  username: 'rowan',
  email: 'rowan@example.com',
  displayName: 'Rowan Ash',
  avatarUrl: null,
  primaryGuildId: null,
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

const northwatch = {
  ...ashenKeep,
  id: 'northwatch',
  name: 'Northwatch',
};

function renderPage(path = '/app'): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, networkMode: 'always' } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/app" element={<AppHomePage />} />
          <Route
            path="/app/guilds/:guildId/settings"
            element={<h1>Settings stand-in</h1>}
          />
          <Route
            path="/app/settings"
            element={<h1>User settings stand-in</h1>}
          />
          <Route path="/login" element={<SignedOutLogin />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function SignedOutLogin(): React.JSX.Element {
  const [params] = useSearchParams();
  return <h1>{`Sign in stand-in ${params.get('inviteToken') ?? ''}`}</h1>;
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
        if (url.endsWith('/join')) {
          return new Promise<Response>(() => undefined);
        }
        if (url.endsWith('/voice')) {
          return json({ channels: [] });
        }
        if (url.endsWith('/read-state')) {
          return json({ channels: [] });
        }
        if (/\/channels\/[^/]+\/read$/.test(url)) {
          return new Response(null, { status: 204 });
        }
        if (url.endsWith('/mentions/unread')) {
          return json({ channels: [] });
        }
        if (url.includes('/api/v1/notifications')) {
          return json({ notifications: [], unreadCount: 0, nextCursor: null });
        }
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
        if (
          url.includes('/api/v1/guilds/') &&
          url.endsWith('/invitations') &&
          init?.method === 'POST'
        ) {
          return json(
            {
              id: 'inv-1',
              token: 'invite-token',
              expiresAt: '2026-01-02T00:00:00.000Z',
            },
            201,
          );
        }
        if (url.includes('/api/v1/invitations/') && url.endsWith('/accept')) {
          return json(northwatch);
        }
        if (url.includes('/api/v1/invitations/')) {
          const token = decodeURIComponent(
            url.split('/api/v1/invitations/')[1]?.split('/')[0] ?? '',
          );
          if (token === 'missing') {
            return json({ message: 'Invitation not found' }, 404);
          }
          return json({
            guild: { id: northwatch.id, name: northwatch.name },
            expiresAt: '2026-01-02T12:00:00.000Z',
            alreadyMember: false,
          });
        }
        if (url.includes('/messages')) {
          return json({ messages: [], nextCursor: null });
        }
        if (url.endsWith('/steam-activity')) {
          return json({ members: [] });
        }
        if (url.endsWith('/events')) {
          return json([]);
        }
        if (url.includes('/channels')) {
          return json({
            sections: [],
            channels: [
              {
                id: 'channel-general',
                guildId: ashenKeep.id,
                sectionId: null,
                name: 'general',
                type: 'text',
                emoji: '⚔️',
                gameTag: null,
                position: 0,
                createdAt: ashenKeep.createdAt,
                updatedAt: ashenKeep.updatedAt,
              },
              {
                id: 'channel-voice',
                guildId: ashenKeep.id,
                sectionId: null,
                name: 'raid-voice',
                type: 'voice',
                emoji: '🎙️',
                gameTag: null,
                position: 1,
                createdAt: ashenKeep.createdAt,
                updatedAt: ashenKeep.updatedAt,
              },
            ],
            canManage: false,
          });
        }
        if (url.includes('/members')) {
          return json({
            ownerId: ashenKeep.ownerId,
            canManageMembers: false,
            viewerTier: 'member',
            offline: [],
            online: [
              {
                id: user.id,
                username: user.username,
                displayName: user.displayName,
                avatarUrl: null,
                joinedAt: ashenKeep.createdAt,
                tier: 'administrator',
              },
            ],
          });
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
    expect(
      await screen.findByRole('navigation', { name: 'Members' }),
    ).toHaveTextContent('Rowan Ash');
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

  it('opens text chat for the selected channel', async () => {
    renderPage();

    fireEvent.click(
      await screen.findByRole('button', { name: 'general, text channel' }),
    );

    expect(
      await screen.findByRole('region', { name: 'general chat' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Message #general')).toBeInTheDocument();
  });

  it('joins a voice channel beside the open chat and leaves it', async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', { name: 'general, text channel' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'raid-voice, voice channel' }),
    );

    const call = await screen.findByRole('region', { name: 'Voice call' });
    expect(within(call).getByText('raid-voice')).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'general chat' }),
    ).toBeInTheDocument();

    fireEvent.click(within(call).getByRole('button', { name: 'Leave voice' }));
    expect(
      screen.queryByRole('region', { name: 'Voice call' }),
    ).not.toBeInTheDocument();
  });

  it('copies an invite link for the selected guild', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderPage();

    expect(
      await screen.findByRole('button', { name: 'Current guild: Ashen Keep' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));

    expect(await screen.findByText('Invite link copied')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/app?inviteToken=invite-token`,
    );
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/guilds/ashen-keep/invitations'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('sends a signed-out invite link to login with the token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ message: 'Unauthorized' }, 401)),
    );
    renderPage('/app?inviteToken=invite-token');

    expect(
      await screen.findByRole('heading', {
        name: 'Sign in stand-in invite-token',
      }),
    ).toBeInTheDocument();
  });

  it('previews an invitation and dismisses it without joining', async () => {
    renderPage('/app?inviteToken=invite-token');

    expect(
      await screen.findByRole('dialog', { name: 'Join Northwatch' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("You've been invited to Northwatch."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Join Northwatch' }),
      ).not.toBeInTheDocument();
    });
    expect(fetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/accept'),
      expect.anything(),
    );
  });

  it('accepts an invitation and selects that guild', async () => {
    renderPage('/app?inviteToken=invite-token');

    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }));

    expect(
      await screen.findByRole('button', { name: 'Current guild: Northwatch' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Join Northwatch' }),
      ).not.toBeInTheDocument();
    });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/invitations/invite-token/accept'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('opens guild settings for the selected guild', async () => {
    renderPage();

    expect(
      await screen.findByRole('button', { name: 'Current guild: Ashen Keep' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guild settings' }));

    expect(
      await screen.findByRole('heading', { name: 'Settings stand-in' }),
    ).toBeInTheDocument();
  });

  it('opens user settings from the avatar menu', async () => {
    renderPage();

    const banner = await screen.findByRole('banner');
    fireEvent.click(
      await within(banner).findByRole('button', { name: 'Rowan Ash' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'User settings' }));

    expect(
      await screen.findByRole('heading', { name: 'User settings stand-in' }),
    ).toBeInTheDocument();
  });

  it('logs out from the avatar menu', async () => {
    renderPage();

    const banner = await screen.findByRole('banner');
    fireEvent.click(
      await within(banner).findByRole('button', { name: 'Rowan Ash' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Log out' }));

    expect(
      await screen.findByRole('heading', { name: /Sign in stand-in/ }),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/auth\/logout$/),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('selects the guild named in the query', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = requestUrl(input);
        if (url.endsWith('/read-state')) {
          return json({ channels: [] });
        }
        if (/\/channels\/[^/]+\/read$/.test(url)) {
          return new Response(null, { status: 204 });
        }
        if (url.endsWith('/mentions/unread')) {
          return json({ channels: [] });
        }
        if (url.endsWith('/api/v1/guilds')) {
          return json([ashenKeep, northwatch]);
        }
        if (url.includes('/members')) {
          return json({
            ownerId: northwatch.ownerId,
            canManageMembers: false,
            viewerTier: 'member',
            offline: [],
            online: [
              {
                id: user.id,
                username: user.username,
                displayName: user.displayName,
                avatarUrl: null,
                joinedAt: northwatch.createdAt,
                tier: 'administrator',
              },
            ],
          });
        }
        if (url.includes('/channels')) {
          return json({ sections: [], channels: [], canManage: false });
        }
        return json(user);
      }),
    );
    renderPage('/app?guild=northwatch');

    expect(
      await screen.findByRole('button', { name: 'Current guild: Northwatch' }),
    ).toBeInTheDocument();
  });

  it.each([
    { path: '/app', primary: 'northwatch', opens: 'Northwatch' },
    { path: '/app', primary: null, opens: 'Ashen Keep' },
    { path: '/app', primary: 'left-guild', opens: 'Ashen Keep' },
    {
      path: '/app?guild=ashen-keep',
      primary: 'northwatch',
      opens: 'Ashen Keep',
    },
  ])(
    'opens $opens at $path when the primary guild is $primary',
    async ({ path, primary, opens }) => {
      const usual = globalThis.fetch;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo, init?: RequestInit) => {
          const url = requestUrl(input);
          if (url.endsWith('/api/v1/users/me')) {
            return json({ ...user, primaryGuildId: primary });
          }
          if (url.endsWith('/api/v1/guilds')) {
            return json([ashenKeep, northwatch]);
          }
          return usual(input, init);
        }),
      );
      renderPage(path);

      expect(
        await screen.findByRole('button', { name: `Current guild: ${opens}` }),
      ).toBeInTheDocument();
    },
  );

  it('hides accept when the invitation cannot be previewed', async () => {
    renderPage('/app?inviteToken=missing');

    expect(
      await screen.findByRole('dialog', { name: 'Guild invitation' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('This invitation is no longer valid.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Accept' }),
    ).not.toBeInTheDocument();
  });

  describe('without an open channel', () => {
    /** Answers some requests differently, the rest as usual. */
    function override(
      answer: (url: string) => Response | Promise<Response> | null,
    ): void {
      const usual = vi.mocked(fetch).getMockImplementation();
      vi.mocked(fetch).mockImplementation(
        async (input, init) =>
          answer(requestUrl(input as RequestInfo)) ??
          usual?.(input, init) ??
          json(null, 404),
      );
    }

    it('opens a channel from the guild home', async () => {
      renderPage();
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Ashen Keep' }),
      ).toBeInTheDocument();
      fireEvent.click(
        await screen.findByRole('button', { name: 'Open #general' }),
      );
      expect(
        await screen.findByRole('region', { name: 'general chat' }),
      ).toBeInTheDocument();
    });

    it('opens a mention at its message', async () => {
      override((url) =>
        url.endsWith('/mentions/unread')
          ? json({
              channels: [
                {
                  channelId: 'channel-general',
                  count: 1,
                  oldestMessageId: 'mention-1',
                },
              ],
            })
          : null,
      );
      renderPage();
      fireEvent.click(
        await screen.findByRole('button', { name: 'Go to the message' }),
      );
      expect(
        await screen.findByRole('region', { name: 'general chat' }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(
          vi
            .mocked(fetch)
            .mock.calls.some(([input]) =>
              requestUrl(input as RequestInfo).includes('around=mention-1'),
            ),
        ).toBe(true),
      );
    });

    it('welcomes a user without guilds only once guilds have loaded', async () => {
      let answerGuilds: (response: Response) => void = () => undefined;
      const guildsResponse = new Promise<Response>((resolve) => {
        answerGuilds = resolve;
      });
      override((url) =>
        url.endsWith('/api/v1/guilds') ? guildsResponse : null,
      );
      renderPage();
      expect(
        await screen.findByRole('button', { name: 'Rowan Ash' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Loading your guilds')).toBeInTheDocument();
      expect(screen.queryByText('Welcome to Guildcore')).toBeNull();

      answerGuilds(json([]));
      const main = within(screen.getByRole('main'));
      expect(
        await main.findByRole('heading', { name: 'Welcome to Guildcore' }),
      ).toBeInTheDocument();
      fireEvent.click(main.getByRole('button', { name: 'Create a guild' }));
      expect(
        await screen.findByRole('dialog', { name: /guild/i }),
      ).toBeInTheDocument();
    });
  });

  describe('notifications', () => {
    const raidsChannel = {
      id: 'channel-raids',
      guildId: northwatch.id,
      sectionId: null,
      name: 'raids',
      type: 'text',
      emoji: '⚔️',
      gameTag: null,
      position: 0,
      createdAt: northwatch.createdAt,
      updatedAt: northwatch.updatedAt,
    };

    const eventUpdated = {
      id: 'notification-event',
      type: 'event_updated',
      createdAt: '2026-12-16T12:00:00.000Z',
      read: true,
      guildId: northwatch.id,
      channelId: raidsChannel.id,
      messageId: 'event-message',
      eventId: 'event-1',
      actorId: 'mina',
      data: {
        guildName: 'Northwatch',
        channelName: 'raids',
        eventName: 'Raid night',
        actorName: 'Mina Cole',
      },
    };

    function eventMessage(id: string, text: string) {
      return {
        id,
        channelId: raidsChannel.id,
        author: {
          id: 'mina',
          username: 'mina',
          displayName: 'Mina Cole',
          avatarUrl: null,
        },
        clientMessageId: null,
        kind: 'user',
        parts: [{ type: 'text', text }],
        createdAt: '2026-12-10T12:00:00.000Z',
        editedAt: null,
        deletedAt: null,
        pinnedAt: null,
        pinnedBy: null,
      };
    }

    function stub(
      notifications: unknown[],
      options: { raidsGone?: boolean } = {},
    ): void {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo) => {
          const url = requestUrl(input);
          if (url.endsWith('/read-state')) {
            return json({ channels: [] });
          }
          if (/\/channels\/[^/]+\/read$/.test(url)) {
            return new Response(null, { status: 204 });
          }
          if (url.endsWith('/mentions/unread')) {
            return json({ channels: [] });
          }
          if (url.includes('/api/v1/notifications')) {
            return json({ notifications, unreadCount: 0, nextCursor: null });
          }
          if (url.endsWith('/api/v1/guilds')) {
            return json([ashenKeep, northwatch]);
          }
          if (url.includes('around=event-message')) {
            return json({
              messages: [eventMessage('event-message', 'The raid event')],
              nextCursor: null,
              newerCursor: null,
            });
          }
          if (url.includes('/messages')) {
            return json({
              messages: [eventMessage('latest', 'Latest chatter')],
              nextCursor: 'older',
            });
          }
          if (url.endsWith('/events')) {
            return json([]);
          }
          if (url.includes(`/guilds/${northwatch.id}/channels`)) {
            return json({
              sections: [],
              channels: options.raidsGone ? [] : [raidsChannel],
              canManage: false,
            });
          }
          if (url.includes('/channels')) {
            return json({ sections: [], channels: [], canManage: false });
          }
          if (url.includes('/members')) {
            return json({
              ownerId: user.id,
              canManageMembers: false,
              viewerTier: 'member',
              online: [],
              offline: [],
            });
          }
          return json(user);
        }),
      );
    }

    async function openFromBell(name: RegExp): Promise<void> {
      fireEvent.click(
        await screen.findByRole('button', { name: 'Notifications' }),
      );
      fireEvent.click(await screen.findByRole('button', { name }));
    }

    it('opens the event message in its own guild and channel', async () => {
      stub([eventUpdated]);
      renderPage();
      expect(
        await screen.findByRole('button', {
          name: 'Current guild: Ashen Keep',
        }),
      ).toBeInTheDocument();

      await openFromBell(/Raid night, has been updated/);

      expect(
        await screen.findByRole('button', {
          name: 'Current guild: Northwatch',
        }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole('region', { name: 'raids chat' }),
      ).toBeInTheDocument();
      expect(await screen.findByText('The raid event')).toBeInTheDocument();
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(([input]) =>
            requestUrl(input as RequestInfo).includes(
              '/channels/channel-raids/messages?around=event-message',
            ),
          ),
      ).toBe(true);
    });

    it('selects the guild a join notification names', async () => {
      stub([
        {
          ...eventUpdated,
          id: 'notification-joined',
          type: 'guild_joined',
          channelId: null,
          messageId: null,
          eventId: null,
          actorId: null,
          data: { guildName: 'Northwatch' },
        },
      ]);
      renderPage();
      expect(
        await screen.findByRole('button', {
          name: 'Current guild: Ashen Keep',
        }),
      ).toBeInTheDocument();

      await openFromBell(/You joined Northwatch/);

      expect(
        await screen.findByRole('button', {
          name: 'Current guild: Northwatch',
        }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: /chat/ })).toBeNull();
    });

    it('explains a guild the user has left', async () => {
      stub([{ ...eventUpdated, guildId: 'gone-guild' }]);
      renderPage();
      await openFromBell(/Raid night, has been updated/);
      expect(
        await screen.findByText('You are no longer a member of that guild.'),
      ).toBeInTheDocument();
    });

    it('explains a channel that is gone', async () => {
      stub([eventUpdated], { raidsGone: true });
      renderPage();
      await openFromBell(/Raid night, has been updated/);
      expect(
        await screen.findByRole('button', {
          name: 'Current guild: Northwatch',
        }),
      ).toBeInTheDocument();
      expect(
        await screen.findByText('That channel is no longer available.'),
      ).toBeInTheDocument();
    });
  });
});
