import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentUserQueryKey } from '../../api/auth';
import { guildEventsQueryKey } from '../../api/event-cache';
import {
  channelTree,
  guildEvent,
  guildId,
  memberList,
} from '../EventSection/event-fixtures';
import { GuildSidebar } from './GuildSidebar';

type Handler = (payload: unknown) => void;

const handlers = new Map<string, Set<Handler>>();

const socket = vi.hoisted(() => ({
  connected: true,
  emit: vi.fn(
    (_event: string, _body: unknown, ack?: (result: { ok: true }) => void) => {
      ack?.({ ok: true });
    },
  ),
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

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

function renderSidebar(): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(currentUserQueryKey, {
    id: 'ada',
    username: 'ada',
    email: 'ada@example.com',
    displayName: 'Ada Member',
    avatarUrl: null,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = requestUrl(input);
      if (url.endsWith('/events')) {
        return Response.json([guildEvent('raid', { name: 'Raid night' })]);
      }
      if (url.endsWith('/channels')) {
        return Response.json(channelTree);
      }
      if (url.endsWith('/members')) {
        return Response.json(memberList(false));
      }
      return Response.json({ message: 'missing' }, { status: 404 });
    }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <GuildSidebar guildId={guildId} />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('GuildSidebar', () => {
  beforeEach(() => {
    handlers.clear();
    socket.emit.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows members above events and joins the guild room', async () => {
    renderSidebar();
    const sidebar = screen.getByRole('complementary', { name: 'Guild' });
    expect(sidebar).toBeInTheDocument();
    expect(await screen.findByText('Ada Member')).toBeInTheDocument();
    expect(await screen.findByText('Raid night')).toBeInTheDocument();
    const members = screen.getByRole('navigation', { name: 'Members' });
    const events = screen.getByRole('region', { name: 'Events' });
    expect(
      members.compareDocumentPosition(events) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(socket.emit).toHaveBeenCalledWith(
      'guild.subscribe',
      { guildId },
      expect.any(Function),
    );
  });

  it('follows events created, updated and removed elsewhere', async () => {
    const queryClient = renderSidebar();
    expect(await screen.findByText('Raid night')).toBeInTheDocument();

    fire('event.created', guildEvent('scrim', { name: 'Scrim' }));
    expect(await screen.findByText('Scrim')).toBeInTheDocument();

    fire(
      'event.updated',
      guildEvent('scrim', {
        name: 'Scrim',
        participants: [
          { id: 'ada', username: 'ada', displayName: 'Ada', avatarUrl: null },
        ],
      }),
    );
    expect(await screen.findByText('Going')).toBeInTheDocument();

    fire('event.deleted', { id: 'raid', guildId, channelId: 'channel-1' });
    await waitFor(() => {
      expect(screen.queryByText('Raid night')).not.toBeInTheDocument();
    });

    fire('event.created', { ...guildEvent('other'), guildId: 'guild-2' });
    expect(
      queryClient
        .getQueryData<{ id: string }[]>(guildEventsQueryKey(guildId))
        ?.map((event) => event.id),
    ).toEqual(['scrim']);
  });
});
