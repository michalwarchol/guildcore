import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuildMemberList } from '../../api/guilds';
import type { GuildSteamActivity, MemberSteamProfile } from '../../api/steam';
import { publicSteamProfile } from '../MemberSteamProfile/member-steam-fixtures';
import { currentUserQueryKey } from '../../api/auth';
import { MembersSection } from './MembersSection';

const handlers = vi.hoisted(
  () => new Map<string, Set<(payload: unknown) => void>>(),
);

const socket = vi.hoisted(() => ({
  connected: true,
  emit: vi.fn(),
  on: vi.fn((event: string, handler: (payload: unknown) => void) => {
    const set = handlers.get(event) ?? new Set();
    set.add(handler);
    handlers.set(event, set);
  }),
  off: vi.fn((event: string, handler: (payload: unknown) => void) => {
    handlers.get(event)?.delete(handler);
  }),
}));

vi.mock('../../realtime/messages-socket', () => ({
  retainMessagesSocket: () => socket,
  releaseMessagesSocket: vi.fn(),
}));

function fire(event: string, payload: unknown): void {
  act(() => {
    for (const handler of handlers.get(event) ?? []) {
      handler(payload);
    }
  });
}

const guildId = 'guild-1';

const list: GuildMemberList = {
  ownerId: 'user-owner',
  canManageMembers: true,
  viewerTier: 'administrator',
  online: [
    {
      id: 'user-owner',
      username: 'zara',
      displayName: 'Zara Owner',
      avatarUrl: null,
      joinedAt: '2026-01-01T00:00:00.000Z',
      tier: 'administrator',
    },
  ],
  offline: [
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

let steamActivity: GuildSteamActivity = { members: [] };
let steamProfile: MemberSteamProfile | null = null;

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
  tierStatus = 204,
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
      if (method === 'PUT') {
        return tierStatus === 204
          ? new Response(null, { status: 204 })
          : Response.json(
              { message: 'Missing permission' },
              { status: tierStatus },
            );
      }
      if (url.endsWith('/steam-activity')) {
        return Response.json(steamActivity);
      }
      if (url.endsWith('/steam')) {
        return steamProfile
          ? Response.json(steamProfile)
          : Response.json({ message: 'Not found' }, { status: 404 });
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
    steamActivity = { members: [] };
    steamProfile = null;
  });

  it('shows what members are playing on Steam', async () => {
    steamActivity = {
      members: [
        {
          userId: 'user-ada',
          personaName: 'ada_steam',
          profileUrl: null,
          playing: { gameId: '730', name: 'Counter-Strike 2' },
        },
      ],
    };
    renderSidebar();

    expect(
      await screen.findByTitle('Playing Counter-Strike 2'),
    ).toBeInTheDocument();
    expect(screen.getByText('zara')).toBeInTheDocument();
  });

  it("opens a member's profile with their Steam games", async () => {
    steamProfile = publicSteamProfile;
    renderSidebar();

    fireEvent.click(await screen.findByRole('button', { name: /^Ada Member/ }));

    const dialog = screen.getByRole('dialog', { name: 'Ada Member' });
    expect(
      await within(dialog).findByRole('list', { name: 'Recently played' }),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/users/user-ada/steam'),
      expect.anything(),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens a profile without a Steam section when none is visible', async () => {
    renderSidebar();

    fireEvent.click(await screen.findByRole('button', { name: /^Zara Owner/ }));

    const dialog = screen.getByRole('dialog', { name: 'Zara Owner' });
    await waitFor(() => {
      expect(
        within(dialog).queryByText('Loading Steam profile'),
      ).not.toBeInTheDocument();
    });
    expect(
      within(dialog).queryByRole('heading', { name: 'Steam' }),
    ).not.toBeInTheDocument();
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
        offline: [],
        online: [
          list.online[0],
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

  it('offers each tier change an administrator may make and confirms it', async () => {
    const queryClient = renderSidebar(rankedList('administrator'));
    signIn(queryClient, 'user-owner');

    expect(await menuLabels('Ada Member')).toEqual([
      'Promote to Admin',
      'Promote to Mod',
      'Remove from guild',
    ]);
    expect(await menuLabels('Mia Moderator')).toEqual([
      'Promote to Admin',
      'Relegate to Member',
      'Remove from guild',
    ]);
    expect(await menuLabels('Abe Admin')).toEqual([
      'Relegate to Mod',
      'Relegate to Member',
      'Remove from guild',
    ]);

    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for Ada Member' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Promote to Mod' }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining(
          `/api/v1/guilds/${guildId}/members/user-ada/tier`,
        ),
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ tier: 'moderator' }),
        }),
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Ada Member is now a Moderator.',
    );
  });

  it('limits a moderator to tiers at or below their own', async () => {
    const queryClient = renderSidebar(rankedList('moderator'));
    signIn(queryClient, 'user-mia');

    expect(await menuLabels('Ada Member')).toEqual([
      'Promote to Mod',
      'Remove from guild',
    ]);
    expect(await menuLabels('Abe Admin')).toEqual(['Remove from guild']);
    expect(await menuLabels('Mia Moderator')).toEqual(['Remove from guild']);
  });

  it('offers no tier changes to a member', async () => {
    const queryClient = renderSidebar({
      ...rankedList('member'),
      canManageMembers: false,
    });
    signIn(queryClient, 'user-ada');

    expect(await screen.findByText('Mia Moderator')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Actions for/ }),
    ).not.toBeInTheDocument();
  });

  it('shows a danger alert when the tier change fails', async () => {
    const queryClient = renderSidebar(rankedList('administrator'), null, 403);
    signIn(queryClient, 'user-owner');

    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Mia Moderator' }),
    );
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Relegate to Member' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Mia Moderator's role could not be changed.",
    );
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

describe('MembersSection presence', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    steamActivity = { members: [] };
    steamProfile = null;
  });

  it('lists online members above offline ones and dims the offline', async () => {
    renderSidebar();

    const online = await screen.findByRole('region', { name: 'Online' });
    const offline = screen.getByRole('region', { name: 'Offline' });
    expect(
      within(online).getByRole('button', { name: 'Online — 1' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(offline).getByRole('button', { name: 'Offline — 1' }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(within(online).getByText('Zara Owner')).toBeInTheDocument();
    expect(within(offline).getByText('Ada Member')).toBeInTheDocument();
    expect(
      online.compareDocumentPosition(offline) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      within(offline).getByText('Ada Member').closest('[data-presence]'),
    ).toHaveAttribute('data-presence', 'offline');
  });

  it('collapses a group', async () => {
    renderSidebar();

    fireEvent.click(await screen.findByRole('button', { name: 'Offline — 1' }));
    expect(screen.getByText('Ada Member')).not.toBeVisible();
    expect(screen.getByText('Zara Owner')).toBeVisible();
  });

  it('moves a member when their presence changes', async () => {
    renderSidebar();
    await screen.findByText('Ada Member');

    fire('user.presence_changed', {
      guildId,
      userId: 'user-ada',
      status: 'online',
    });
    const online = screen.getByRole('region', { name: 'Online' });
    expect(await within(online).findByText('Ada Member')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Offline — 0' }),
    ).toBeInTheDocument();

    fire('user.presence_changed', {
      guildId,
      userId: 'user-owner',
      status: 'offline',
    });
    const offline = screen.getByRole('region', { name: 'Offline' });
    expect(await within(offline).findByText('Zara Owner')).toBeInTheDocument();
  });
});

function rankedList(
  viewerTier: GuildMemberList['viewerTier'],
): GuildMemberList {
  return {
    ...list,
    viewerTier,
    offline: [],
    online: [
      list.online[0],
      {
        id: 'user-abe',
        username: 'abe',
        displayName: 'Abe Admin',
        avatarUrl: null,
        joinedAt: '2026-01-01T06:00:00.000Z',
        tier: 'administrator',
      },
      {
        id: 'user-mia',
        username: 'mia',
        displayName: 'Mia Moderator',
        avatarUrl: null,
        joinedAt: '2026-01-01T12:00:00.000Z',
        tier: 'moderator',
      },
      list.offline[0],
    ],
  };
}

function signIn(queryClient: QueryClient, id: string): void {
  queryClient.setQueryData(currentUserQueryKey, {
    id,
    username: id,
    email: `${id}@example.com`,
    displayName: id,
    avatarUrl: null,
  });
}

async function menuLabels(displayName: string): Promise<string[]> {
  fireEvent.click(
    await screen.findByRole('button', { name: `Actions for ${displayName}` }),
  );
  const labels = screen
    .getAllByRole('menuitem')
    .map((item) => item.textContent ?? '');
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => {
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
  });
  return labels;
}
