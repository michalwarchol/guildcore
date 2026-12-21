import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuildEvent } from '../../api/events';
import type { EventPart, Message } from '../../api/messages';
import type { GuildReadState } from '../../api/read-state';
import { currentUserQueryKey } from '../../api/auth';
import { ChannelChat, type JumpRequest } from './ChannelChat';

type Handler = (payload: never) => void;

const handlers = new Map<string, Set<Handler>>();

function fire(event: string, payload: unknown): void {
  act(() => {
    for (const handler of handlers.get(event) ?? []) {
      (handler as (value: unknown) => void)(payload);
    }
  });
}

const socket = vi.hoisted(() => {
  return {
    connected: true,
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(
      (
        _event: string,
        _body: unknown,
        ack?: (result: { ok: true }) => void,
      ) => {
        ack?.({ ok: true });
      },
    ),
    on: vi.fn((event: string, handler: Handler) => {
      const set = handlers.get(event) ?? new Set<Handler>();
      set.add(handler);
      handlers.set(event, set);
    }),
    off: vi.fn((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    }),
  };
});

vi.mock('../../realtime/messages-socket', () => ({
  retainMessagesSocket: () => socket,
  releaseMessagesSocket: vi.fn(),
}));

const channel = { id: 'channel-1', name: 'general', guildId: 'guild-1' };

let unreadMentions: {
  channels: { channelId: string; count: number; oldestMessageId: string }[];
} = { channels: [] };

let readState: GuildReadState = { channels: [] };

function message(
  id: string,
  text: string,
  clientMessageId: string | null = null,
): Message {
  return {
    id,
    channelId: channel.id,
    author: {
      id: 'user-2',
      username: 'mina',
      displayName: 'Mina Cole',
      avatarUrl: null,
    },
    clientMessageId,
    kind: 'user',
    parts: [{ type: 'text', text }],
    createdAt: '2026-12-03T15:00:00.000Z',
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

function ownMessage(id: string, text: string): Message {
  return {
    ...message(id, text),
    author: {
      id: 'user-1',
      username: 'rowan',
      displayName: 'Rowan Ash',
      avatarUrl: null,
    },
  };
}

function membersResponse(): Response {
  return Response.json({
    ownerId: 'user-2',
    canManageMembers: false,
    viewerTier: 'member',
    offline: [],
    online: [
      {
        id: 'user-2',
        username: 'mina',
        displayName: 'Mina Cole',
        avatarUrl: null,
        joinedAt: '2026-12-01T00:00:00.000Z',
        tier: 'administrator',
      },
      {
        id: 'user-1',
        username: 'rowan',
        displayName: 'Rowan Ash',
        avatarUrl: null,
        joinedAt: '2026-12-02T00:00:00.000Z',
        tier: 'member',
      },
    ],
  });
}

function renderChat(jumpRequest?: JumpRequest): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(currentUserQueryKey, {
    id: 'user-1',
    username: 'rowan',
    email: 'rowan@example.com',
    displayName: 'Rowan Ash',
    avatarUrl: null,
  });
  render(
    <QueryClientProvider client={queryClient}>
      <ChannelChat channel={channel} jumpRequest={jumpRequest} />
    </QueryClientProvider>,
  );
}

describe('ChannelChat', () => {
  beforeEach(() => {
    unreadMentions = { channels: [] };
    readState = { channels: [] };
    handlers.clear();
    socket.emit.mockClear();
    document.cookie = 'guildcore.csrf=token-1';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith('/read-state')) {
          return Response.json(readState);
        }
        if (/\/channels\/[^/]+\/read$/.test(url)) {
          return new Response(null, { status: 204 });
        }
        if (url.endsWith('/mentions/unread')) {
          return Response.json(unreadMentions);
        }
        const method = (init?.method ?? 'GET').toUpperCase();
        if (
          method === 'POST' &&
          url.includes('/messages') &&
          init?.body instanceof FormData
        ) {
          const form = init.body;
          return Response.json(
            {
              ...message(
                'server-files',
                '',
                form.get('clientMessageId') as string,
              ),
              author: {
                id: 'user-1',
                username: 'rowan',
                displayName: 'Rowan Ash',
                avatarUrl: null,
              },
              parts: form.getAll('attachments').map((entry) => ({
                type: 'attachment',
                url: 'https://files.example/plan',
                filename: (entry as File).name,
                contentType: (entry as File).type,
                size: (entry as File).size,
              })),
            },
            { status: 201 },
          );
        }
        if (method === 'POST' && url.includes('/messages')) {
          const body = JSON.parse(readBody(init)) as {
            clientMessageId: string;
            parts: Array<{ type: 'text'; text: string }>;
          };
          return Response.json(
            message(
              'server-1',
              body.parts[0]?.text ?? '',
              body.clientMessageId,
            ),
            { status: 201 },
          );
        }
        if (url.includes('/users/me')) {
          return currentUserResponse();
        }
        if (url.endsWith('/members')) {
          return membersResponse();
        }
        return Response.json({
          messages: [message('m1', 'Already here')],
          nextCursor: null,
        });
      }),
    );
  });

  it('colors message authors by their guild tier', async () => {
    renderChat();

    await waitFor(() => {
      expect(
        screen.getByText('Mina Cole').closest('[data-tier]'),
      ).toHaveAttribute('data-tier', 'administrator');
    });
    expect(screen.getByText(', Administrator')).toBeInTheDocument();
  });

  it('subscribes, appends a live message, and sends without duplicating the echo', async () => {
    renderChat();

    expect(await screen.findByText('Already here')).toBeInTheDocument();
    expect(socket.emit).toHaveBeenCalledWith(
      'channel.subscribe',
      { channelId: channel.id },
      expect.any(Function),
    );

    fire('message.created', message('m2', 'From the socket'));
    expect(await screen.findByText('From the socket')).toBeInTheDocument();

    const field = screen.getByLabelText('Message #general');
    fireEvent.change(field, { target: { value: 'Hello' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() => {
      const post = vi.mocked(fetch).mock.calls.find((call) => {
        const init = call[1];
        return (init?.method ?? 'GET').toUpperCase() === 'POST';
      });
      expect(post).toBeDefined();
      const body = JSON.parse(readBody(post?.[1])) as {
        clientMessageId: string;
        parts: Array<{ type: 'text'; text: string }>;
      };
      expect(body.parts).toEqual([{ type: 'text', text: 'Hello' }]);
      expect(body.clientMessageId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );
    });

    const post = vi.mocked(fetch).mock.calls.find((call) => {
      return (call[1]?.method ?? 'GET').toUpperCase() === 'POST';
    });
    const body = JSON.parse(readBody(post?.[1])) as {
      clientMessageId: string;
    };
    fire('message.created', message('server-1', 'Hello', body.clientMessageId));

    expect(screen.getAllByText('Hello')).toHaveLength(1);
  });

  it('shows messages posted while you were in another channel', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(currentUserQueryKey, {
      id: 'user-1',
      username: 'rowan',
      email: 'rowan@example.com',
      displayName: 'Rowan Ash',
      avatarUrl: null,
    });
    const other = { id: 'channel-2', name: 'random', guildId: 'guild-1' };
    const view = (shown: typeof channel) => (
      <QueryClientProvider client={queryClient}>
        <ChannelChat channel={shown} />
      </QueryClientProvider>
    );
    const { rerender } = render(view(channel));
    expect(await screen.findByText('Already here')).toBeInTheDocument();

    rerender(view(other));
    expect(await screen.findByLabelText('Message #random')).toBeInTheDocument();

    // Posted in channel-1 while the reader was away, so no socket event.
    const fetchMock = vi.mocked(fetch);
    const defaultFetch = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input, init) => {
      const url = requestUrl(input as RequestInfo);
      if (url.includes(`/channels/${channel.id}/messages`)) {
        return Response.json({
          messages: [
            message('m2', 'Posted while away'),
            message('m1', 'Already here'),
          ],
          nextCursor: null,
        });
      }
      return defaultFetch!(input, init);
    });

    rerender(view(channel));

    expect(await screen.findByText('Posted while away')).toBeInTheDocument();
    expect(screen.getByText('Already here')).toBeInTheDocument();
  });

  it('sends picked files as multipart form data', async () => {
    renderChat();
    expect(await screen.findByText('Already here')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Attachment files'), {
      target: {
        files: [
          new File(['%PDF-1.4\n'], 'plan.pdf', { type: 'application/pdf' }),
        ],
      },
    });
    expect(
      await screen.findByRole('list', { name: 'Files to send' }),
    ).toHaveTextContent('plan.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(
      await screen.findByRole('link', { name: 'plan.pdf' }),
    ).toHaveAttribute('href', 'https://files.example/plan');
    const post = vi.mocked(fetch).mock.calls.find((call) => {
      return (call[1]?.method ?? 'GET').toUpperCase() === 'POST';
    });
    const form = post?.[1]?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.has('parts')).toBe(false);
    expect((form.get('attachments') as File).name).toBe('plan.pdf');
    expect(
      screen.queryByRole('list', { name: 'Files to send' }),
    ).not.toBeInTheDocument();
  });

  it('names the refused file when the server rejects its type', async () => {
    const serverMessage =
      'scan.pdf is not a supported file. Use PDF, ZIP, Office documents, UTF-8 text or images.';
    const listFetch = vi.mocked(fetch);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        if ((init?.method ?? 'GET').toUpperCase() === 'POST') {
          return Response.json(
            {
              statusCode: 415,
              error: 'Unsupported Media Type',
              message: serverMessage,
            },
            { status: 415 },
          );
        }
        return listFetch(input, init);
      }),
    );
    renderChat();
    expect(await screen.findByText('Already here')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Attachment files'), {
      target: {
        files: [
          new File(['%PDF-1.4\n'], 'scan.pdf', { type: 'application/pdf' }),
        ],
      },
    });
    expect(
      await screen.findByRole('list', { name: 'Files to send' }),
    ).toHaveTextContent('scan.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(serverMessage);
    expect(
      screen.getByRole('list', { name: 'Files to send' }),
    ).toHaveTextContent('scan.pdf');
  });

  it('announces typing while drafting and stops when the message is sent', async () => {
    renderChat();
    await screen.findByText('Already here');
    const field = screen.getByLabelText('Message #general');

    fireEvent.change(field, { target: { value: 'H' } });
    fireEvent.change(field, { target: { value: 'He' } });
    expect(
      socket.emit.mock.calls.filter(
        ([event]) => event === 'channel.typing.start',
      ),
    ).toEqual([['channel.typing.start', { channelId: channel.id }]]);

    fireEvent.keyDown(field, { key: 'Enter' });
    expect(socket.emit).toHaveBeenCalledWith('channel.typing.stop', {
      channelId: channel.id,
    });
  });

  it('shows other members typing at the end of the list, never yourself', async () => {
    renderChat();
    await screen.findByText('Already here');

    fire('channel.typing', {
      channelId: channel.id,
      typing: true,
      user: {
        id: 'user-1',
        username: 'rowan',
        displayName: 'Rowan Ash',
        avatarUrl: null,
      },
    });
    fire('channel.typing', {
      channelId: channel.id,
      typing: true,
      user: {
        id: 'user-2',
        username: 'mina',
        displayName: 'Mina Cole',
        avatarUrl: null,
      },
    });

    expect(screen.getByText('Mina Cole is typing')).toBeInTheDocument();
    expect(screen.queryByText('Rowan Ash is typing')).not.toBeInTheDocument();

    fire('channel.typing', {
      channelId: channel.id,
      typing: false,
      userId: 'user-2',
    });
    expect(screen.queryByText('Mina Cole is typing')).not.toBeInTheDocument();
  });

  it('edits your own message from the composer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith('/read-state')) {
          return Response.json(readState);
        }
        if (/\/channels\/[^/]+\/read$/.test(url)) {
          return new Response(null, { status: 204 });
        }
        if (url.endsWith('/mentions/unread')) {
          return Response.json(unreadMentions);
        }
        const method = (init?.method ?? 'GET').toUpperCase();
        if (url.includes('/users/me')) {
          return currentUserResponse();
        }
        if (url.endsWith('/members')) {
          return membersResponse();
        }
        if (method === 'PATCH') {
          const body = JSON.parse(readBody(init)) as {
            parts: Array<{ type: 'text'; text: string }>;
          };
          return Response.json({
            ...ownMessage('m1', body.parts[0]?.text ?? ''),
            editedAt: '2026-12-03T16:00:00.000Z',
          });
        }
        return Response.json({
          messages: [ownMessage('m1', 'Hello there')],
          nextCursor: null,
        });
      }),
    );
    renderChat();

    expect(await screen.findByText('Hello there')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Actions for message from Rowan Ash',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));

    const field = screen.getByLabelText('Edit message in #general');
    expect(field).toHaveValue('Hello there');
    expect(screen.getByText('Editing')).toBeInTheDocument();
    expect(
      screen.getByText('Hello there', { selector: 'blockquote' }),
    ).toBeInTheDocument();
    fireEvent.change(field, { target: { value: 'Hello team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      const patch = vi.mocked(fetch).mock.calls.find((call) => {
        return (call[1]?.method ?? 'GET').toUpperCase() === 'PATCH';
      });
      expect(JSON.parse(readBody(patch?.[1]))).toEqual({
        parts: [{ type: 'text', text: 'Hello team' }],
      });
    });
    expect(await screen.findByText('Hello team')).toBeInTheDocument();
    expect(screen.getByText('edited')).toBeInTheDocument();
  });

  it('copies message text and confirms it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    renderChat();

    expect(await screen.findByText('Already here')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Actions for message from Mina Cole',
      }),
    );
    expect(
      screen.queryByRole('menuitem', { name: 'Edit' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy text' }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('Already here');
    });
    expect(screen.getByRole('status')).toHaveTextContent('Message copied');
  });

  it('removes your own message after confirmation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        const url = requestUrl(input);
        if (url.endsWith('/read-state')) {
          return Response.json(readState);
        }
        if (/\/channels\/[^/]+\/read$/.test(url)) {
          return new Response(null, { status: 204 });
        }
        if (url.endsWith('/mentions/unread')) {
          return Response.json(unreadMentions);
        }
        const method = (init?.method ?? 'GET').toUpperCase();
        if (url.includes('/users/me')) {
          return currentUserResponse();
        }
        if (url.endsWith('/members')) {
          return membersResponse();
        }
        if (method === 'DELETE') {
          return new Response(null, { status: 204 });
        }
        return Response.json({
          messages: [ownMessage('m1', 'Please delete me')],
          nextCursor: null,
        });
      }),
    );
    renderChat();

    expect(await screen.findByText('Please delete me')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Actions for message from Rowan Ash',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(
      screen.getByText("Remove Rowan Ash's message? This cannot be undone."),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Please delete me', { selector: 'blockquote' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(await screen.findByText('Message deleted')).toBeInTheDocument();
    await waitFor(() => {
      expect(
        vi.mocked(fetch).mock.calls.some((call) => {
          return (call[1]?.method ?? 'GET').toUpperCase() === 'DELETE';
        }),
      ).toBe(true);
    });
  });
  describe('events', () => {
    const me = {
      id: 'user-1',
      username: 'rowan',
      displayName: 'Rowan Ash',
      avatarUrl: null,
    };
    const host = {
      id: 'user-2',
      username: 'mina',
      displayName: 'Mina Cole',
      avatarUrl: null,
    };
    const startsAt = new Date(Date.now() + 24 * 3_600_000).toISOString();
    const part: EventPart = {
      type: 'event',
      eventId: 'event-1',
      name: 'Raid night',
      description: '',
      startsAt,
      durationMinutes: 60,
      maxSlots: 5,
    };

    function liveEvent(participants = [host]): GuildEvent {
      return {
        id: 'event-1',
        guildId: channel.guildId,
        channelId: channel.id,
        messageId: 'event-message',
        creator: me,
        name: 'Raid night',
        description: '',
        startsAt,
        durationMinutes: 60,
        endsAt: new Date(Date.parse(startsAt) + 3_600_000).toISOString(),
        maxSlots: 5,
        participants,
        createdAt: '2026-12-01T00:00:00.000Z',
      };
    }

    function eventMessage(): Message {
      return {
        ...ownMessage('event-message', ''),
        parts: [part],
      };
    }

    function stubEvents(initialMessages: Message[]): void {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo, init?: RequestInit) => {
          const url = requestUrl(input);
          if (url.endsWith('/read-state')) {
            return Response.json(readState);
          }
          if (/\/channels\/[^/]+\/read$/.test(url)) {
            return new Response(null, { status: 204 });
          }
          if (url.endsWith('/mentions/unread')) {
            return Response.json(unreadMentions);
          }
          const method = (init?.method ?? 'GET').toUpperCase();
          if (url.includes('/users/me')) {
            return currentUserResponse();
          }
          if (url.endsWith('/members')) {
            return Response.json({
              ownerId: 'user-2',
              canManageMembers: false,
              viewerTier: 'member',
              online: [],
              offline: [],
            });
          }
          if (method === 'POST' && url.endsWith('/events')) {
            const body = JSON.parse(readBody(init)) as {
              clientMessageId: string;
            };
            return Response.json(
              {
                event: liveEvent([me]),
                message: {
                  ...eventMessage(),
                  clientMessageId: body.clientMessageId,
                },
              },
              { status: 201 },
            );
          }
          if (method === 'PATCH' && url.endsWith('/events/event-1')) {
            const changes = JSON.parse(readBody(init)) as Partial<EventPart>;
            return Response.json({
              event: { ...liveEvent([me]), ...changes },
              message: {
                ...eventMessage(),
                parts: [{ ...part, ...changes }],
                editedAt: '2026-12-12T10:00:00.000Z',
              },
            });
          }
          if (url.endsWith('/participants/me') && method === 'PUT') {
            return Response.json(liveEvent([host, me]));
          }
          if (method === 'DELETE' && url.includes('/events/')) {
            return new Response(null, { status: 204 });
          }
          if (url.includes('/events/event-1')) {
            return Response.json(liveEvent());
          }
          return Response.json({ messages: initialMessages, nextCursor: null });
        }),
      );
    }

    it('creates an event from the composer and shows its card', async () => {
      stubEvents([message('m1', 'Already here')]);
      renderChat();
      expect(await screen.findByText('Already here')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
      const dialog = screen.getByRole('dialog', { name: 'New event' });
      expect(dialog).toHaveAccessibleDescription(
        'Posted in #general. You join it automatically.',
      );
      fireEvent.change(within(dialog).getByLabelText('Event name'), {
        target: { value: 'Raid night' },
      });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Create event' }),
      );

      const card = await screen.findByRole('region', { name: 'Raid night' });
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(
        within(card).getByRole('checkbox', { name: 'Going' }),
      ).toBeChecked();
    });

    it('updates the event from the message menu', async () => {
      stubEvents([eventMessage()]);
      renderChat();
      const card = await screen.findByRole('region', { name: 'Raid night' });
      await waitFor(() =>
        expect(
          within(card).getByRole('checkbox', { name: 'Going' }),
        ).toBeEnabled(),
      );

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Actions for message from Rowan Ash',
        }),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: 'Update event' }));
      const dialog = screen.getByRole('dialog', { name: 'Update event' });
      const name = within(dialog).getByLabelText('Event name');
      expect(name).toHaveValue('Raid night');
      fireEvent.change(name, { target: { value: 'Boss night' } });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Save changes' }),
      );

      const updated = await screen.findByRole('region', { name: 'Boss night' });
      expect(within(updated).getByText('1 / 5')).toBeInTheDocument();
      expect(screen.getByText('edited')).toBeInTheDocument();
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      // The same modal goes back to creating afterwards.
      fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
      const create = screen.getByRole('dialog', { name: 'New event' });
      expect(within(create).getByLabelText('Event name')).toHaveValue('');
    });

    it('joins from the card and removes the event from the message menu', async () => {
      stubEvents([eventMessage()]);
      renderChat();

      const card = await screen.findByRole('region', { name: 'Raid night' });
      const going = within(card).getByRole('checkbox', { name: 'Going' });
      await waitFor(() => expect(going).toBeEnabled());
      expect(going).not.toBeChecked();
      fireEvent.click(going);
      await waitFor(() => expect(going).toBeChecked());
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/events/event-1/participants/me'),
        expect.objectContaining({ method: 'PUT' }),
      );

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Actions for message from Rowan Ash',
        }),
      );
      expect(
        screen.queryByRole('menuitem', { name: 'Edit' }),
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('menuitem', { name: 'Remove event' }));
      const dialog = screen.getByRole('dialog', { name: 'Remove event' });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Remove event' }),
      );

      expect(await screen.findByText('Message deleted')).toBeInTheDocument();
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/events/event-1'),
        expect.objectContaining({ method: 'DELETE' }),
      );
      expect(
        screen.queryByRole('region', { name: 'Raid night' }),
      ).not.toBeInTheDocument();
    });
  });

  describe('pinned messages', () => {
    const rowan = {
      id: 'user-1',
      username: 'rowan',
      displayName: 'Rowan Ash',
      avatarUrl: null,
    };

    function pinnedCopy(source: Message): Message {
      return {
        ...source,
        pinnedAt: '2026-12-04T10:00:00.000Z',
        pinnedBy: rowan,
      };
    }

    const recent = message('m1', 'Recent news');
    const oldTarget = {
      ...message('old-1', 'Old target'),
      createdAt: '2026-01-01T10:00:00.000Z',
    };

    function stubPins(
      options: { pinStatus?: number; windowStatus?: number } = {},
    ): void {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo, init?: RequestInit) => {
          const url = requestUrl(input);
          if (url.endsWith('/read-state')) {
            return Response.json(readState);
          }
          if (/\/channels\/[^/]+\/read$/.test(url)) {
            return new Response(null, { status: 204 });
          }
          if (url.endsWith('/mentions/unread')) {
            return Response.json(unreadMentions);
          }
          const method = (init?.method ?? 'GET').toUpperCase();
          if (url.includes('/users/me')) {
            return currentUserResponse();
          }
          if (url.endsWith('/members')) {
            return membersResponse();
          }
          if (url.endsWith('/pin') && method === 'PUT') {
            if (options.pinStatus) {
              return Response.json(
                {
                  statusCode: options.pinStatus,
                  message: 'This channel already has 50 pinned messages',
                },
                { status: options.pinStatus },
              );
            }
            return Response.json(pinnedCopy(recent));
          }
          if (url.endsWith('/pin') && method === 'DELETE') {
            return Response.json(oldTarget);
          }
          if (url.endsWith('/pins')) {
            return Response.json({
              messages: [pinnedCopy(recent), pinnedCopy(oldTarget)],
            });
          }
          if (url.includes('around=old-1') && options.windowStatus) {
            return Response.json(
              {
                statusCode: options.windowStatus,
                message: 'Message not found',
              },
              { status: options.windowStatus },
            );
          }
          if (method === 'POST' && url.includes('/messages')) {
            const sent = JSON.parse(readBody(init)) as {
              clientMessageId: string;
            };
            return Response.json(
              message('sent', 'Back to now', sent.clientMessageId),
              { status: 201 },
            );
          }
          if (url.includes('around=old-1')) {
            return Response.json({
              messages: [
                message('old-2', 'Old after'),
                pinnedCopy(oldTarget),
                message('old-0', 'Old before'),
              ],
              nextCursor: 'older',
              newerCursor: 'newer',
            });
          }
          return Response.json({ messages: [recent], nextCursor: 'more' });
        }),
      );
    }

    function requested(fragment: string, method = 'GET'): boolean {
      return vi
        .mocked(fetch)
        .mock.calls.some(
          (call) =>
            requestUrl(call[0] as RequestInfo).includes(fragment) &&
            (call[1]?.method ?? 'GET').toUpperCase() === method,
        );
    }

    it('pins a message from its menu and marks it', async () => {
      stubPins();
      renderChat();
      expect(await screen.findByText('Recent news')).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Actions for message from Mina Cole',
        }),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: 'Pin message' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Message pinned',
      );
      expect(requested('/messages/m1/pin', 'PUT')).toBe(true);
      const row = screen.getByText('Recent news').closest('article');
      expect(
        within(row as HTMLElement).getByText('Pinned'),
      ).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Actions for message from Mina Cole',
        }),
      );
      expect(
        screen.getByRole('menuitem', { name: 'Unpin message' }),
      ).toBeInTheDocument();
    });

    it('explains a refused pin', async () => {
      stubPins({ pinStatus: 409 });
      renderChat();
      expect(await screen.findByText('Recent news')).toBeInTheDocument();

      fireEvent.click(
        screen.getByRole('button', {
          name: 'Actions for message from Mina Cole',
        }),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: 'Pin message' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This channel already has 50 pinned messages',
      );
    });

    it('lists pins from the header and unpins from the list', async () => {
      stubPins();
      renderChat();
      expect(await screen.findByText('Recent news')).toBeInTheDocument();
      expect(requested('/pins')).toBe(false);

      fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
      const panel = screen.getByRole('dialog', { name: 'Pinned messages' });
      expect(await within(panel).findByText('Old target')).toBeInTheDocument();
      expect(within(panel).getByText('Recent news')).toBeInTheDocument();

      fireEvent.click(
        within(panel).getAllByRole('button', {
          name: 'Unpin message from Mina Cole',
        })[1] as HTMLElement,
      );

      await waitFor(() => {
        expect(within(panel).queryByText('Old target')).not.toBeInTheDocument();
      });
      expect(requested('/messages/old-1/pin', 'DELETE')).toBe(true);
      expect(screen.getByRole('status')).toHaveTextContent('Message unpinned');
    });

    it('scrolls to a pinned message that is already loaded', async () => {
      const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
      stubPins();
      renderChat();
      expect(await screen.findByText('Recent news')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Jump to message from Mina Cole: Recent news',
        }),
      );

      const row = screen.getByText('Recent news').closest('article');
      await waitFor(() => expect(row).toHaveFocus());
      expect(scrollIntoView.mock.contexts).toContain(row);
      expect(requested('around=')).toBe(false);
      scrollIntoView.mockRestore();
    });

    it('stays on the newest messages when a pinned one is gone', async () => {
      stubPins({ windowStatus: 404 });
      renderChat();
      expect(await screen.findByText('Recent news')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Jump to message from Mina Cole: Old target',
        }),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'That message is no longer available.',
      );
      expect(await screen.findByText('Recent news')).toBeInTheDocument();
    });

    it('returns to the newest messages when sending from an old window', async () => {
      stubPins();
      renderChat();
      expect(await screen.findByText('Recent news')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Jump to message from Mina Cole: Old target',
        }),
      );
      expect(await screen.findByText('Old after')).toBeInTheDocument();

      const field = screen.getByLabelText('Message #general');
      fireEvent.change(field, { target: { value: 'Back to now' } });
      fireEvent.keyDown(field, { key: 'Enter' });

      expect(await screen.findByText('Recent news')).toBeInTheDocument();
      expect(screen.queryByText('Old after')).not.toBeInTheDocument();
      expect(await screen.findByText('Back to now')).toBeInTheDocument();
    });

    it('jumps to a message asked for from outside the chat', async () => {
      stubPins();
      renderChat({ messageId: 'old-1', key: 1 });

      expect(await screen.findByText('Old target')).toBeInTheDocument();
      expect(requested('/channels/channel-1/messages?around=old-1')).toBe(true);
      await waitFor(() =>
        expect(screen.getByText('Old target').closest('article')).toHaveFocus(),
      );
    });

    it('scrolls to a requested message that is already loaded', async () => {
      stubPins();
      renderChat({ messageId: 'm1', key: 1 });

      const row = (await screen.findByText('Recent news')).closest('article');
      await waitFor(() => expect(row).toHaveFocus());
      expect(requested('around=')).toBe(false);
    });

    it('opens history around an old message and jumps back to the latest', async () => {
      stubPins();
      renderChat();
      expect(await screen.findByText('Recent news')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
      fireEvent.click(
        await screen.findByRole('button', {
          name: 'Jump to message from Mina Cole: Old target',
        }),
      );

      expect(await screen.findByText('Old target')).toBeInTheDocument();
      const log = screen.getByRole('log', { name: 'Messages' });
      expect(within(log).getByText('Old after')).toBeInTheDocument();
      expect(within(log).queryByText('Recent news')).not.toBeInTheDocument();
      expect(requested('/channels/channel-1/messages?around=old-1')).toBe(true);
      await waitFor(() =>
        expect(screen.getByText('Old target').closest('article')).toHaveFocus(),
      );

      fireEvent.click(screen.getByRole('button', { name: 'Jump to latest' }));

      const live = screen.getByRole('log', { name: 'Messages' });
      expect(await within(live).findByText('Recent news')).toBeInTheDocument();
      expect(within(live).queryByText('Old target')).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Jump to latest' }),
      ).not.toBeInTheDocument();
    });
  });

  describe('mentions', () => {
    const ROWAN = '11111111-1111-4111-8111-111111111111';
    const MINA = '22222222-2222-4222-8222-222222222222';
    const rowan = {
      id: ROWAN,
      username: 'rowan',
      displayName: 'Rowan Ash',
      avatarUrl: null,
    };
    const mina = {
      id: MINA,
      username: 'mina',
      displayName: 'Mina Cole',
      avatarUrl: null,
    };
    let hasFocus: { mockRestore: () => void };
    let observed: Element[];
    let notify: (entries: Partial<IntersectionObserverEntry>[]) => void;

    function mentionMessage(id: string, text: string, author = mina): Message {
      return { ...message(id, text), author };
    }

    function stubMentions(history: Message[]): void {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo, init?: RequestInit) => {
          const url = requestUrl(input);
          const method = (init?.method ?? 'GET').toUpperCase();
          if (url.endsWith('/read-state')) {
            return Response.json(readState);
          }
          if (/\/channels\/[^/]+\/read$/.test(url)) {
            return new Response(null, { status: 204 });
          }
          if (url.endsWith('/mentions/unread')) {
            return Response.json(unreadMentions);
          }
          if (url.endsWith('/mentions/read')) {
            return new Response(null, { status: 204 });
          }
          if (url.includes('/users/me')) {
            return Response.json({ ...rowan, email: 'rowan@example.com' });
          }
          if (url.endsWith('/members')) {
            return Response.json({
              ownerId: MINA,
              canManageMembers: false,
              viewerTier: 'member',
              offline: [],
              online: [
                {
                  ...mina,
                  joinedAt: '2026-12-01T00:00:00.000Z',
                  tier: 'member',
                },
                {
                  ...rowan,
                  joinedAt: '2026-12-01T00:00:00.000Z',
                  tier: 'member',
                },
              ],
            });
          }
          if (method === 'PATCH') {
            const body = JSON.parse(readBody(init)) as {
              parts: Array<{ type: 'text'; text: string }>;
            };
            return Response.json({
              ...mentionMessage('own', body.parts[0]?.text ?? '', rowan),
              editedAt: '2026-12-03T16:00:00.000Z',
            });
          }
          return Response.json({ messages: history, nextCursor: null });
        }),
      );
    }

    function renderAsRowan(): {
      unmount: () => void;
      switchTo: (target: typeof channel) => void;
    } {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      queryClient.setQueryData(currentUserQueryKey, {
        ...rowan,
        email: 'rowan@example.com',
      });
      const view = (target: typeof channel) => (
        <QueryClientProvider client={queryClient}>
          <ChannelChat channel={target} />
        </QueryClientProvider>
      );
      const result = render(view(channel));
      return {
        unmount: result.unmount,
        switchTo: (target) => result.rerender(view(target)),
      };
    }

    function readCalls(): unknown[] {
      return vi
        .mocked(fetch)
        .mock.calls.filter((call) =>
          requestUrl(call[0] as RequestInfo).endsWith('/mentions/read'),
        )
        .map((call) => JSON.parse(readBody(call[1])) as unknown);
    }

    beforeEach(() => {
      observed = [];
      // Several observers may watch the list (mentions, read marker): each
      // entry goes to the observers that watch its element.
      const observers = new Set<{
        callback: (entries: Partial<IntersectionObserverEntry>[]) => void;
        elements: Set<Element>;
      }>();
      const syncObserved = (): void => {
        observed = [
          ...new Set(
            [...observers].flatMap((observer) => [...observer.elements]),
          ),
        ];
      };
      notify = (entries) => {
        for (const observer of observers) {
          const mine = entries.filter(
            (entry) => entry.target && observer.elements.has(entry.target),
          );
          if (mine.length > 0) {
            observer.callback(mine);
          }
        }
      };
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          private readonly state = {
            callback: (_entries: Partial<IntersectionObserverEntry>[]) => {},
            elements: new Set<Element>(),
          };
          constructor(
            callback: (entries: Partial<IntersectionObserverEntry>[]) => void,
          ) {
            this.state.callback = callback;
            observers.add(this.state);
          }
          observe(element: Element): void {
            this.state.elements.add(element);
            syncObserved();
          }
          unobserve(element: Element): void {
            this.state.elements.delete(element);
            syncObserved();
          }
          disconnect(): void {
            this.state.elements.clear();
            observers.delete(this.state);
            syncObserved();
          }
        },
      );
      hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    });

    afterEach(() => {
      hasFocus.mockRestore();
    });

    it('shows mentions of the reader in gold and of others in blue', async () => {
      stubMentions([
        mentionMessage('m1', `hey <@${ROWAN}>`),
        mentionMessage('m2', `and <@${MINA}>`),
      ]);
      renderAsRowan();

      expect(await screen.findByText('@Rowan Ash')).toHaveAttribute(
        'data-mention',
        'self',
      );
      expect(screen.getByText('@Mina Cole')).toHaveAttribute(
        'data-mention',
        'other',
      );
    });

    describe('unread messages', () => {
      const T1 = '2026-12-03T15:00:00.000Z';
      const T2 = '2026-12-03T15:01:00.000Z';
      const T3 = '2026-12-03T15:02:00.000Z';
      const history = [
        { ...mentionMessage('m3', 'third'), createdAt: T3 },
        { ...mentionMessage('m2', 'second'), createdAt: T2 },
        { ...mentionMessage('m1', 'first'), createdAt: T1 },
      ];

      function channelReadCalls(): unknown[] {
        return vi
          .mocked(fetch)
          .mock.calls.filter(
            (call) =>
              requestUrl(call[0] as RequestInfo) ===
              `http://localhost:3000/api/v1/channels/${channel.id}/read`,
          )
          .map((call) => JSON.parse(readBody(call[1])) as unknown);
      }

      function rowOf(id: string): Element | undefined {
        return observed.find(
          (element) => (element as HTMLElement).dataset.messageId === id,
        );
      }

      it('shows a divider above the first unread message and reads up to what was seen', async () => {
        readState = {
          channels: [
            {
              channelId: channel.id,
              lastMessageId: 'm3',
              lastMessageAt: T3,
              lastReadAt: T1,
              lastReadMessageId: 'm1',
            },
          ],
        };
        stubMentions(history);
        renderAsRowan();

        const divider = await screen.findByRole('separator', {
          name: 'New messages',
        });
        expect(divider.nextElementSibling).toHaveAttribute(
          'data-message-id',
          'm2',
        );
        // Only messages past the marker are watched for it.
        await waitFor(() => {
          expect(rowOf('m2')).toBeDefined();
          expect(rowOf('m3')).toBeDefined();
        });
        expect(rowOf('m1')).toBeUndefined();

        act(() => {
          notify([
            { target: rowOf('m3'), isIntersecting: true, intersectionRatio: 1 },
          ]);
        });
        await waitFor(
          () => expect(channelReadCalls()).toEqual([{ messageId: 'm3' }]),
          { timeout: 4000 },
        );
        // Reading on moves the marker, not the divider.
        expect(
          screen.getByRole('separator', { name: 'New messages' }),
        ).toBeInTheDocument();
      }, 10_000);

      it('reads a message seen in an unfocused window, even when leaving at once', async () => {
        // Another window has focus, e.g. the one the author typed in.
        vi.spyOn(document, 'hasFocus').mockReturnValue(false);
        unreadMentions = {
          channels: [
            { channelId: channel.id, count: 1, oldestMessageId: 'm3' },
          ],
        };
        readState = {
          channels: [
            {
              channelId: channel.id,
              lastMessageId: 'm3',
              lastMessageAt: T3,
              lastReadAt: T2,
              lastReadMessageId: 'm2',
            },
          ],
        };
        stubMentions([
          { ...mentionMessage('m3', `gg <@${ROWAN}>`), createdAt: T3 },
          ...history.slice(1),
        ]);
        const { unmount } = renderAsRowan();
        await waitFor(() => expect(rowOf('m3')).toBeDefined());

        act(() => {
          notify([
            { target: rowOf('m3'), isIntersecting: true, intersectionRatio: 1 },
          ]);
        });
        // Leaving straight away, well inside any dwell or send delay.
        unmount();

        await waitFor(
          () => expect(channelReadCalls()).toEqual([{ messageId: 'm3' }]),
          { timeout: 500 },
        );
        // Mentions keep their stricter rule: focus and a dwell.
        expect(readCalls()).toEqual([]);
      });

      it('reads a message seen just before switching to another channel', async () => {
        vi.spyOn(document, 'hasFocus').mockReturnValue(false);
        readState = {
          channels: [
            {
              channelId: channel.id,
              lastMessageId: 'm3',
              lastMessageAt: T3,
              lastReadAt: T2,
              lastReadMessageId: 'm2',
            },
          ],
        };
        stubMentions(history);
        const { switchTo } = renderAsRowan();
        await waitFor(() => expect(rowOf('m3')).toBeDefined());

        act(() => {
          notify([
            { target: rowOf('m3'), isIntersecting: true, intersectionRatio: 1 },
          ]);
        });
        switchTo({ ...channel, id: 'channel-2', name: 'raids' });

        await waitFor(
          () => expect(channelReadCalls()).toEqual([{ messageId: 'm3' }]),
          { timeout: 500 },
        );
      });

      it('shows no divider in a channel that was already read', async () => {
        readState = {
          channels: [
            {
              channelId: channel.id,
              lastMessageId: 'm3',
              lastMessageAt: T3,
              lastReadAt: T3,
              lastReadMessageId: 'm3',
            },
          ],
        };
        stubMentions(history);
        renderAsRowan();

        expect(await screen.findByText('third')).toBeInTheDocument();
        expect(
          screen.queryByRole('separator', { name: 'New messages' }),
        ).not.toBeInTheDocument();
        expect(observed).toEqual([]);
      });
    });

    it('keeps a mention unread until it has been on screen, then reports it', async () => {
      unreadMentions = {
        channels: [{ channelId: channel.id, count: 1, oldestMessageId: 'm1' }],
      };
      stubMentions([
        mentionMessage('m1', `raid at nine <@${ROWAN}>`),
        mentionMessage('m2', 'no mention here'),
      ]);
      renderAsRowan();

      expect(await screen.findByText('1 unread mention')).toBeInTheDocument();
      // Only the message that mentions the reader is watched.
      await waitFor(() =>
        expect(
          observed.map((element) => (element as HTMLElement).dataset.messageId),
        ).toEqual(['m1']),
      );

      // Rendered, but not on screen: nothing is read.
      act(() => {
        notify([
          {
            target: observed[0],
            isIntersecting: false,
            intersectionRatio: 0,
          },
        ]);
      });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      expect(readCalls()).toEqual([]);
      expect(screen.getByText('1 unread mention')).toBeInTheDocument();

      act(() => {
        notify([
          {
            target: observed[0],
            isIntersecting: true,
            intersectionRatio: 1,
          },
        ]);
      });
      await waitFor(
        () => expect(readCalls()).toEqual([{ messageIds: ['m1'] }]),
        {
          timeout: 3000,
        },
      );
      await waitFor(() =>
        expect(screen.queryByText('1 unread mention')).not.toBeInTheDocument(),
      );
    });

    it('jumps to the oldest unread mention', async () => {
      const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
      unreadMentions = {
        channels: [{ channelId: channel.id, count: 2, oldestMessageId: 'm1' }],
      };
      stubMentions([
        mentionMessage('m1', `first <@${ROWAN}>`),
        mentionMessage('m2', `second <@${ROWAN}>`),
      ]);
      renderAsRowan();

      fireEvent.click(
        await screen.findByRole('button', { name: 'Jump to mention' }),
      );

      const row = screen
        .getByText('first', { exact: false })
        .closest('article');
      await waitFor(() => expect(row).toHaveFocus());
      expect(scrollIntoView.mock.contexts).toContain(row);
      expect(screen.getByText('2 unread mentions')).toBeInTheDocument();
      scrollIntoView.mockRestore();
    });

    it('edits mentions as @username and saves them as mentions', async () => {
      stubMentions([mentionMessage('own', `ping <@${MINA}> now`, rowan)]);
      renderAsRowan();

      expect(await screen.findByText('@Mina Cole')).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Actions for message from Rowan Ash',
        }),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));

      const field = screen.getByLabelText('Edit message in #general');
      expect(field).toHaveValue('ping @mina now');
      expect(
        screen.getByText('ping @Mina Cole now', { selector: 'blockquote' }),
      ).toBeInTheDocument();

      fireEvent.change(field, { target: { value: 'ping @mina later' } });
      fireEvent.keyDown(field, { key: 'Enter' });

      await waitFor(() => {
        const patch = vi
          .mocked(fetch)
          .mock.calls.find(
            (call) => (call[1]?.method ?? 'GET').toUpperCase() === 'PATCH',
          );
        expect(JSON.parse(readBody(patch?.[1]))).toEqual({
          parts: [{ type: 'text', text: `ping <@${MINA}> later` }],
        });
      });
    });
  });
});

function currentUserResponse(): Response {
  return Response.json({
    id: 'user-1',
    username: 'rowan',
    email: 'rowan@example.com',
    displayName: 'Rowan Ash',
    avatarUrl: null,
  });
}

function readBody(init?: RequestInit): string {
  return typeof init?.body === 'string' ? init.body : '';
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
