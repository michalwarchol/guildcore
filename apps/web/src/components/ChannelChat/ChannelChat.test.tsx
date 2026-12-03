import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '../../api/messages';
import { currentUserQueryKey } from '../../api/auth';
import { ChannelChat } from './ChannelChat';

const handlers = new Map<string, (message: Message) => void>();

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
    on: vi.fn((event: string, handler: (message: Message) => void) => {
      handlers.set(event, handler);
    }),
    off: vi.fn(),
  };
});

vi.mock('../../realtime/messages-socket', () => ({
  retainMessagesSocket: () => socket,
  releaseMessagesSocket: vi.fn(),
}));

const channel = { id: 'channel-1', name: 'general' };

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
  };
}

function renderChat(): void {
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
      <ChannelChat channel={channel} />
    </QueryClientProvider>,
  );
}

describe('ChannelChat', () => {
  beforeEach(() => {
    handlers.clear();
    socket.emit.mockClear();
    document.cookie = 'guildcore.csrf=token-1';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        const url = requestUrl(input);
        const method = (init?.method ?? 'GET').toUpperCase();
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
        return Response.json({
          messages: [message('m1', 'Already here')],
          nextCursor: null,
        });
      }),
    );
  });

  it('subscribes, appends a live message, and sends without duplicating the echo', async () => {
    renderChat();

    expect(await screen.findByText('Already here')).toBeInTheDocument();
    expect(socket.emit).toHaveBeenCalledWith(
      'channel.subscribe',
      { channelId: channel.id },
      expect.any(Function),
    );

    handlers.get('message.created')?.(message('m2', 'From the socket'));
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
    handlers.get('message.created')?.(
      message('server-1', 'Hello', body.clientMessageId),
    );

    expect(screen.getAllByText('Hello')).toHaveLength(1);
  });
});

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
