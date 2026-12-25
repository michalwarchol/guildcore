import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { Channel, ChannelTree } from '../../api/channels';
import type { UnreadMentions } from '../../api/mentions';
import type { GuildMemberList } from '../../api/guilds';
import type { GuildReadState } from '../../api/read-state';
import type { GuildVoice } from '../../api/voice';
import {
  getVoiceSession,
  joinVoice,
  useVoiceSession,
} from '../../voice/voice-session';
import { ChannelSidebar } from './ChannelSidebar';
import styles from './ChannelSidebar.module.scss';

vi.mock('../../realtime/messages-socket', () => ({
  retainMessagesSocket: () => ({
    connected: false,
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  }),
  releaseMessagesSocket: vi.fn(),
}));

vi.mock('../../voice/voice-session', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('../../voice/voice-session')>();
  return {
    ...original,
    joinVoice: vi.fn(async () => undefined),
    useVoiceSession: vi.fn(original.useVoiceSession),
  };
});

const guildId = 'guild-1';
const raidsId = '11111111-1111-4111-8111-111111111111';
const tacticsId = '22222222-2222-4222-8222-222222222222';

function channel(
  id: string,
  name: string,
  type: Channel['type'],
  sectionId: string | null,
): Channel {
  return {
    id,
    guildId,
    sectionId,
    name,
    type,
    emoji: '⚔️',
    gameTag: null,
    position: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const managedTree: ChannelTree = {
  canManage: true,
  sections: [
    {
      id: raidsId,
      guildId,
      name: 'Raids',
      position: 0,
      channels: [
        channel('channel-general', 'general', 'text', raidsId),
        channel('channel-voice', 'raid-voice', 'voice', raidsId),
      ],
    },
    {
      id: tacticsId,
      guildId,
      name: 'Tactics',
      position: 1,
      channels: [],
    },
  ],
  channels: [channel('channel-lobby', 'lobby', 'text', null)],
};

function member(id: string, displayName: string) {
  return {
    id,
    username: id,
    displayName,
    avatarUrl: null,
    joinedAt: '2026-01-01T00:00:00.000Z',
    tier: 'member' as const,
  };
}

const members: GuildMemberList = {
  ownerId: 'user-owner',
  canManageMembers: true,
  viewerTier: 'administrator',
  online: [
    member('user-owner', 'Olga'),
    member('user-ada', 'Ada'),
    member('user-bea', 'Bea'),
  ],
  offline: [],
};

const calls: Array<{ url: string; method: string; body: string | null }> = [];

function SidebarHarness(): React.JSX.Element {
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(
    null,
  );
  return (
    <ChannelSidebar
      guildId={guildId}
      selectedChannelId={selectedChannelId}
      onSelectChannel={setSelectedChannelId}
    />
  );
}

function renderSidebar(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <SidebarHarness />
    </QueryClientProvider>,
  );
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

function stubTree(
  tree: ChannelTree,
  mentions: UnreadMentions = { channels: [] },
  readState: GuildReadState = { channels: [] },
  voice: GuildVoice = { channels: [] },
): void {
  calls.length = 0;
  document.cookie = 'guildcore.csrf=token-1';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url: requestUrl(input), method, body });
      if (requestUrl(input).endsWith('/read-state')) {
        return Response.json(readState);
      }
      if (requestUrl(input).endsWith('/voice')) {
        return Response.json(voice);
      }
      if (requestUrl(input).endsWith('/users/me')) {
        return Response.json({ id: 'user-ada', displayName: 'Ada' });
      }
      if (requestUrl(input).endsWith('/members')) {
        return Response.json(members);
      }
      if (/\/channels\/[^/]+\/read$/.test(requestUrl(input))) {
        return new Response(null, { status: 204 });
      }
      if (requestUrl(input).endsWith('/mentions/unread')) {
        return Response.json(mentions);
      }
      if (
        method === 'DELETE' ||
        requestUrl(input).endsWith('/sections/order')
      ) {
        return new Response(null, { status: 204 });
      }
      if (requestUrl(input).endsWith('/game-tags')) {
        return Response.json([
          { slug: 'cs2', name: 'Counter-Strike 2' },
          { slug: 'dota2', name: 'Dota 2' },
          { slug: 'leagueoflegends', name: 'League of Legends' },
          { slug: 'battlefield6', name: 'Battlefield 6' },
        ]);
      }
      if (method === 'POST' || method === 'PATCH') {
        return Response.json(
          { id: 'created' },
          { status: method === 'POST' ? 201 : 200 },
        );
      }
      return Response.json(tree);
    }),
  );
}

function dataTransfer(): DataTransfer {
  const store = new Map<string, string>();
  return {
    effectAllowed: 'all',
    dropEffect: 'none',
    setData(type: string, value: string) {
      store.set(type, value);
    },
    getData(type: string) {
      return store.get(type) ?? '';
    },
  } as DataTransfer;
}

describe('ChannelSidebar', () => {
  beforeEach(() => {
    stubTree(managedTree);
  });

  it('joins a voice channel and keeps the open text channel', async () => {
    stubTree(managedTree);
    renderSidebar();
    const lobby = await screen.findByRole('button', {
      name: 'lobby, text channel',
    });
    fireEvent.click(lobby);
    fireEvent.click(
      screen.getByRole('button', { name: 'raid-voice, voice channel' }),
    );

    expect(joinVoice).toHaveBeenCalledWith(
      { guildId, channelId: 'channel-voice', channelName: 'raid-voice' },
      expect.any(Function),
      expect.any(Function),
    );
    expect(lobby).toHaveAttribute('aria-current', 'true');
  });

  it('lists people in a voice channel and lets moderators disconnect them', async () => {
    stubTree(managedTree, undefined, undefined, {
      channels: [
        {
          channelId: 'channel-voice',
          participants: ['user-owner', 'user-ada', 'user-bea'].map(
            (userId) => ({ userId, joinedAt: '2026-01-01T00:00:00.000Z' }),
          ),
        },
      ],
    });
    renderSidebar();

    const list = await screen.findByRole('list', { name: 'In raid-voice' });
    expect(await within(list).findByText('Bea')).toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    // Neither the owner nor the reader can be disconnected.
    const action = await within(list).findByRole('button', {
      name: /^Voice actions for/,
    });
    expect(action).toHaveAccessibleName('Voice actions for Bea');

    fireEvent.click(action);
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Disconnect from voice' }),
    );
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'DELETE',
          url: expect.stringMatching(
            /\/voice\/channels\/channel-voice\/participants\/user-bea$/,
          ),
        }),
      ),
    );
  });

  it('changes the volume of others in the current call only', async () => {
    const inCall = {
      ...getVoiceSession(),
      status: 'connected' as const,
      call: { guildId, channelId: 'channel-voice', channelName: 'raid-voice' },
      people: ['user-ada', 'user-bea'].map((userId) => ({
        userId,
        muted: false,
        speaking: false,
      })),
    };
    const original = vi.mocked(useVoiceSession).getMockImplementation();
    vi.mocked(useVoiceSession).mockImplementation(() => inCall);
    onTestFinished(() => {
      vi.mocked(useVoiceSession).mockImplementation(
        original ?? getVoiceSession,
      );
      localStorage.clear();
    });
    stubTree(
      {
        ...managedTree,
        channels: [channel('channel-other', 'other-voice', 'voice', null)],
      },
      undefined,
      undefined,
      {
        channels: [
          {
            channelId: 'channel-other',
            participants: [
              { userId: 'user-owner', joinedAt: '2026-01-01T00:00:00.000Z' },
            ],
          },
        ],
      },
    );
    renderSidebar();

    const other = await screen.findByRole('list', { name: 'In other-voice' });
    expect(await within(other).findByText('Olga')).toBeInTheDocument();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Voice actions for Bea' }),
    );
    // Neither the reader nor someone in another channel has a volume.
    expect(
      screen.getAllByRole('button', { name: /^Voice actions for/ }),
    ).toHaveLength(1);

    const slider = await screen.findByRole('slider', { name: 'Volume' });
    expect(slider).toHaveValue('100');
    fireEvent.change(slider, { target: { value: '35' } });
    expect(slider).toHaveValue('35');
  });

  it('marks the chosen channel as current', async () => {
    renderSidebar();
    const general = await screen.findByRole('button', {
      name: 'general, text channel',
    });

    fireEvent.click(general);

    expect(general).toHaveAttribute('aria-current', 'true');
  });

  it('lists sections before unsectioned channels, with type icons', async () => {
    renderSidebar();

    const general = await screen.findByRole('button', {
      name: 'general, text channel',
    });
    const voice = screen.getByRole('button', {
      name: 'raid-voice, voice channel',
    });
    const lobby = screen.getByRole('button', { name: 'lobby, text channel' });
    const raids = screen.getByRole('heading', { name: 'Raids' });
    const tactics = screen.getByRole('heading', { name: 'Tactics' });

    expect(general.querySelector('rect')).toBeNull();
    expect(general.querySelector('path')?.getAttribute('d')).toContain('M9 4');
    expect(voice.querySelector('rect')).not.toBeNull();
    expect(
      raids.compareDocumentPosition(tactics) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      tactics.compareDocumentPosition(lobby) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      general.compareDocumentPosition(voice) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('shows manager actions and keeps new channel from posting', async () => {
    renderSidebar();

    expect(
      await screen.findByRole('button', { name: 'New section' }),
    ).toBeInTheDocument();
    const create = screen.getByRole('button', { name: 'New channel' });
    fireEvent.click(create);
    expect(
      screen.getByRole('dialog', { name: 'New channel' }),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    const transfer = dataTransfer();
    const lobby = screen.getByRole('button', { name: 'lobby, text channel' });
    const raids = screen.getByRole('heading', { name: 'Raids' });
    fireEvent.dragStart(lobby, { dataTransfer: transfer });
    fireEvent.dragOver(raids, { dataTransfer: transfer });
    expect(document.querySelector(`.${styles.insertLine}`)).toBeInTheDocument();
    // The line marks the drop; the hovered section itself is not outlined.
    expect(raids.closest('section')).toHaveAttribute('class', styles.section);
    fireEvent.drop(raids, { dataTransfer: transfer });

    await waitFor(() => {
      expect(
        calls.find(
          (call) =>
            call.method === 'PATCH' &&
            call.url.endsWith('/channels/channel-lobby'),
        )?.body,
      ).toBe(JSON.stringify({ sectionId: raidsId }));
    });

    const general = screen.getByRole('button', {
      name: 'general, text channel',
    });
    const unsectioned = screen.getByRole('list', {
      name: 'Channels without a section',
    });
    const outTransfer = dataTransfer();
    fireEvent.dragStart(general, { dataTransfer: outTransfer });
    fireEvent.dragOver(unsectioned, { dataTransfer: outTransfer });
    fireEvent.drop(unsectioned, { dataTransfer: outTransfer });
    await waitFor(() => {
      expect(
        calls.find(
          (call) =>
            call.method === 'PATCH' &&
            call.url.endsWith('/channels/channel-general'),
        )?.body,
      ).toBe(JSON.stringify({ sectionId: null }));
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for general' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove channel' }));
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.method === 'DELETE' &&
            call.url.endsWith('/channels/channel-general'),
        ),
      ).toBe(true);
    });
  });

  it('reorders sections when one is dropped on another', async () => {
    renderSidebar();
    const raids = await screen.findByRole('heading', { name: 'Raids' });
    const tactics = screen.getByRole('heading', { name: 'Tactics' });
    const transfer = dataTransfer();
    fireEvent.dragStart(raids, { dataTransfer: transfer });
    fireEvent.dragOver(tactics, { dataTransfer: transfer });
    fireEvent.drop(tactics, { dataTransfer: transfer });

    await waitFor(() => {
      expect(
        calls.find(
          (call) =>
            call.method === 'PATCH' && call.url.endsWith('/sections/order'),
        )?.body,
      ).toBe(JSON.stringify({ sectionIds: [tacticsId, raidsId] }));
    });
  });

  it('renames a channel and announces it', async () => {
    renderSidebar();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for lobby' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'Channel name' });
    fireEvent.change(input, { target: { value: '  hangout  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(
      await screen.findByText('Channel renamed to hangout'),
    ).toBeInTheDocument();
    const patch = calls.find(
      (call) =>
        call.method === 'PATCH' && call.url.endsWith('/channels/channel-lobby'),
    );
    expect(patch?.body).toBe(JSON.stringify({ name: 'hangout' }));
  });

  it('removes a section and keeps the confirm copy about its channels', async () => {
    renderSidebar();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Raids' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(
      screen.getByText(
        'Remove Raids? Channels in this section will stay in the server, outside any section.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove section' }));
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.method === 'DELETE' &&
            call.url.endsWith(`/sections/${raidsId}`),
        ),
      ).toBe(true);
    });
  });

  it('draws an insertion line after a section when that section is dragged downward', async () => {
    renderSidebar();
    const raids = await screen.findByRole('heading', { name: 'Raids' });
    const tactics = screen.getByRole('heading', { name: 'Tactics' });
    const transfer = dataTransfer();
    fireEvent.dragStart(raids, { dataTransfer: transfer });
    fireEvent.dragOver(tactics, { dataTransfer: transfer });

    const line = document.querySelector(`.${styles.insertLine}`);
    expect(line).toBeInTheDocument();
    expect(
      tactics.compareDocumentPosition(line as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(tactics.closest('section')).toHaveAttribute('class', styles.section);
  });

  it('hides management controls from members', async () => {
    stubTree({ ...managedTree, canManage: false });
    renderSidebar();
    await screen.findByRole('button', { name: 'general, text channel' });
    expect(
      screen.queryByRole('button', { name: 'New channel' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions for general' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions for Raids' }),
    ).not.toBeInTheDocument();
  });

  it('hides the new section button until a channel exists', async () => {
    stubTree({ sections: [], channels: [], canManage: true });
    renderSidebar();
    expect(
      await screen.findByRole('button', { name: 'New channel' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'New section' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('No channels yet')).toBeInTheDocument();
  });

  it('creates a section from the name dialog', async () => {
    renderSidebar();
    fireEvent.click(await screen.findByRole('button', { name: 'New section' }));
    fireEvent.change(screen.getByLabelText('Section name'), {
      target: { value: 'Weekend' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create section' }));

    await waitFor(() => {
      expect(
        calls.find(
          (call) => call.method === 'POST' && call.url.endsWith('/sections'),
        )?.body,
      ).toBe(JSON.stringify({ name: 'Weekend' }));
    });
  });

  it('moves a section with the arrow keys on its heading', async () => {
    renderSidebar();
    const raids = await screen.findByRole('heading', { name: 'Raids' });
    expect(raids).toHaveAttribute('tabindex', '0');

    fireEvent.keyDown(raids, { key: 'ArrowUp' });
    fireEvent.keyDown(raids, { key: 'ArrowDown' });

    await waitFor(() => {
      expect(
        calls.filter(
          (call) =>
            call.method === 'PATCH' && call.url.endsWith('/sections/order'),
        ),
      ).toEqual([
        expect.objectContaining({
          body: JSON.stringify({ sectionIds: [tacticsId, raidsId] }),
        }),
      ]);
    });
  });

  it('keeps one section menu open and closes it on Escape or a click outside', async () => {
    renderSidebar();
    const raidsActions = await screen.findByRole('button', {
      name: 'Actions for Raids',
    });
    const tacticsActions = screen.getByRole('button', {
      name: 'Actions for Tactics',
    });

    fireEvent.click(raidsActions);
    expect(raidsActions).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.pointerDown(tacticsActions);
    fireEvent.click(tacticsActions);
    expect(raidsActions).toHaveAttribute('aria-expanded', 'false');
    expect(tacticsActions).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('menu')).toHaveLength(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.click(raidsActions);
    fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.click(raidsActions);
    fireEvent.pointerDown(raidsActions);
    fireEvent.click(raidsActions);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('says when a change could not be saved', async () => {
    const working = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        if (requestUrl(input).endsWith('/sections/order')) {
          return Response.json({ message: 'nope' }, { status: 500 });
        }
        return working(input, init);
      }),
    );
    renderSidebar();
    const raids = await screen.findByRole('heading', { name: 'Raids' });

    fireEvent.keyDown(raids, { key: 'ArrowDown' });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That change could not be saved.',
    );
  });

  it('draws no line when a channel is dragged over its own section', async () => {
    renderSidebar();
    const general = await screen.findByRole('button', {
      name: 'general, text channel',
    });
    const raids = screen.getByRole('heading', { name: 'Raids' });
    const transfer = dataTransfer();

    fireEvent.dragStart(general, { dataTransfer: transfer });
    fireEvent.dragOver(raids, { dataTransfer: transfer });
    expect(
      document.querySelector(`.${styles.insertLine}`),
    ).not.toBeInTheDocument();

    fireEvent.drop(raids, { dataTransfer: transfer });
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  it('clears the selection when the open channel is removed', async () => {
    renderSidebar();
    const general = await screen.findByRole('button', {
      name: 'general, text channel',
    });
    fireEvent.click(general);
    expect(general).toHaveAttribute('aria-current', 'true');

    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for general' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(
      screen.getByText('Remove general? This cannot be undone.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove channel' }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'general, text channel' }),
      ).not.toHaveAttribute('aria-current');
    });
  });

  it('keeps the remove dialog open and says why when removing fails', async () => {
    const working = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        if (init?.method === 'DELETE') {
          return Response.json({ message: 'nope' }, { status: 500 });
        }
        return working(input, init);
      }),
    );
    renderSidebar();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for lobby' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove channel' }));

    const dialog = screen.getByRole('dialog', { name: 'Remove channel' });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Channel could not be removed.',
    );
    expect(
      screen.queryByText('That change could not be saved.'),
    ).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(
      screen.queryByRole('dialog', { name: 'Remove channel' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Raids' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(
      within(
        screen.getByRole('dialog', { name: 'Remove section' }),
      ).queryByRole('alert'),
    ).not.toBeInTheDocument();
  });

  it('locks the remove dialog while the removal is saving', async () => {
    const working = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo, init?: RequestInit) =>
        init?.method === 'DELETE'
          ? new Promise<Response>(() => undefined)
          : working(input, init),
      ),
    );
    renderSidebar();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Raids' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove section' }));

    const dialog = screen.getByRole('dialog', { name: 'Remove section' });
    await waitFor(() => {
      expect(
        within(dialog).getByRole('button', { name: 'Cancel' }),
      ).toBeDisabled();
    });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(
      screen.getByRole('dialog', { name: 'Remove section' }),
    ).toBeInTheDocument();
  });

  it('starts fresh when another guild is opened', async () => {
    const working = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        if (requestUrl(input).endsWith('/sections/order')) {
          return Response.json({ message: 'nope' }, { status: 500 });
        }
        return working(input, init);
      }),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const onSelectChannel = vi.fn();
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <ChannelSidebar
          guildId={guildId}
          selectedChannelId={null}
          onSelectChannel={onSelectChannel}
        />
      </QueryClientProvider>,
    );
    fireEvent.keyDown(await screen.findByRole('heading', { name: 'Raids' }), {
      key: 'ArrowDown',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That change could not be saved.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'New channel' }));
    expect(
      screen.getByRole('dialog', { name: 'New channel' }),
    ).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={queryClient}>
        <ChannelSidebar
          guildId="guild-2"
          selectedChannelId={null}
          onSelectChannel={onSelectChannel}
        />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'Raids' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'New channel' }),
    ).not.toBeInTheDocument();
  });

  describe('unread mentions', () => {
    it('shows a red count next to each channel with unread mentions', async () => {
      stubTree(managedTree, {
        channels: [
          { channelId: 'channel-general', count: 3, oldestMessageId: 'm-1' },
          { channelId: 'channel-lobby', count: 120, oldestMessageId: 'm-2' },
        ],
      });
      renderSidebar();

      expect(
        await screen.findByRole('button', {
          name: 'general, text channel, 3 unread mentions',
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', {
          name: 'lobby, text channel, 120 unread mentions',
        }),
      ).toBeInTheDocument();
      expect(
        screen
          .getAllByTestId('mention-badge')
          .map((badge) => badge.textContent),
      ).toEqual(['3', '99+']);
      expect(
        screen.getByRole('button', { name: 'raid-voice, voice channel' }),
      ).toBeInTheDocument();
      expect(calls.map((call) => call.url)).toContain(
        `http://localhost:3000/api/v1/guilds/${guildId}/mentions/unread`,
      );
    });
  });

  describe('unread messages', () => {
    it('bolds channels with new messages, except the one being read', async () => {
      stubTree(
        managedTree,
        { channels: [] },
        {
          channels: [
            {
              channelId: 'channel-general',
              lastMessageId: 'm-2',
              lastMessageAt: '2026-12-03T15:01:00.000Z',
              lastReadAt: '2026-12-03T15:00:00.000Z',
              lastReadMessageId: 'm-1',
            },
            {
              channelId: 'channel-lobby',
              lastMessageId: 'm-9',
              lastMessageAt: '2026-12-03T15:00:00.000Z',
              lastReadAt: '2026-12-03T15:00:00.000Z',
              lastReadMessageId: 'm-9',
            },
          ],
        },
      );
      renderSidebar();

      const general = await screen.findByRole('button', {
        name: 'general, text channel, unread messages',
      });
      expect(
        screen.getByRole('button', { name: 'lobby, text channel' }),
      ).not.toHaveAttribute('data-unread');

      fireEvent.click(general);
      expect(
        await screen.findByRole('button', { name: 'general, text channel' }),
      ).not.toHaveAttribute('data-unread');
    });
  });
});
