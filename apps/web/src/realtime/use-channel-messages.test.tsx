import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MessageHistory, PinnedMessages } from '../api/message-cache';
import {
  messagesQueryKey,
  messageWindowQueryKey,
  pinsQueryKey,
  type Message,
} from '../api/messages';
import { useChannelMessages } from './use-channel-messages';

const listMessages = vi.hoisted(() => vi.fn());

vi.mock('../api/messages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/messages')>()),
  listMessages,
}));

const handlers = new Map<string, (message: Message) => void>();

const socket = vi.hoisted(() => ({
  connected: true,
  emit: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
}));

vi.mock('./messages-socket', () => ({
  retainMessagesSocket: () => socket,
  releaseMessagesSocket: vi.fn(),
}));

function message(id: string, text: string): Message {
  return {
    id,
    channelId: 'c1',
    author: { id: 'me', username: 'me', displayName: 'Me', avatarUrl: null },
    clientMessageId: null,
    kind: 'user',
    parts: [{ type: 'text', text }],
    createdAt: '2026-12-03T15:00:00.000Z',
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

describe('useChannelMessages', () => {
  beforeEach(() => {
    handlers.clear();
    socket.emit.mockReset();
    listMessages.mockReset();
    socket.on.mockImplementation(
      (event: string, handler: (message: Message) => void) => {
        handlers.set(event, handler);
      },
    );
  });

  it('adds new messages, but only changes old ones that are loaded', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData<MessageHistory>(messagesQueryKey('c1'), {
      pages: [{ messages: [message('m1', 'first')], nextCursor: 'older' }],
      pageParams: [undefined],
    });
    renderHook(() => useChannelMessages('c1'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    });
    const fire = (event: string, payload: Message): void => {
      act(() => handlers.get(event)?.(payload));
    };
    const loaded = (): Message[] | undefined =>
      queryClient.getQueryData<MessageHistory>(messagesQueryKey('c1'))?.pages[0]
        ?.messages;

    fire('message.created', message('m2', 'second'));
    fire('message.updated', message('m1', 'edited'));
    fire('message.updated', message('not-loaded', 'old'));
    fire('message.deleted', message('not-loaded', 'old'));

    expect(loaded()).toEqual([
      message('m2', 'second'),
      message('m1', 'edited'),
    ]);
  });

  it('keeps open history windows and the pinned list in step', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(messageWindowQueryKey('c1', 'old'), {
      pages: [{ messages: [message('old', 'before')], nextCursor: null }],
      pageParams: [{ around: 'old' }],
    });
    queryClient.setQueryData<PinnedMessages>(pinsQueryKey('c1'), {
      messages: [],
    });
    renderHook(() => useChannelMessages('c1'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    });
    const fire = (event: string, payload: Message): void => {
      act(() => handlers.get(event)?.(payload));
    };
    const pinned = {
      ...message('old', 'before'),
      pinnedAt: '2026-12-04T00:00:00.000Z',
    };

    fire('message.updated', pinned);
    fire('message.created', message('new', 'not in the window'));

    expect(
      queryClient.getQueryData<MessageHistory>(
        messageWindowQueryKey('c1', 'old'),
      )?.pages[0]?.messages,
    ).toEqual([pinned]);
    expect(
      queryClient.getQueryData<PinnedMessages>(pinsQueryKey('c1'))?.messages,
    ).toEqual([pinned]);

    fire('message.deleted', {
      ...message('old', ''),
      parts: [],
      deletedAt: '2026-12-05T00:00:00.000Z',
    });
    expect(
      queryClient.getQueryData<PinnedMessages>(pinsQueryKey('c1'))?.messages,
    ).toEqual([]);
  });

  describe('opening a channel again', () => {
    function history(...messages: Message[]): MessageHistory {
      return {
        pages: [{ messages, nextCursor: null }],
        pageParams: [undefined],
      };
    }

    function ackWith(ack: { ok: true } | { ok: false; message: string }) {
      socket.emit.mockImplementation(
        (event: string, _payload: unknown, callback?: (a: unknown) => void) => {
          if (event === 'channel.subscribe') {
            callback?.(ack);
          }
        },
      );
    }

    function render(queryClient: QueryClient) {
      return renderHook(() => useChannelMessages('c1'), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        ),
      });
    }

    it('catches up on messages posted while the channel was closed', async () => {
      const queryClient = new QueryClient();
      queryClient.setQueryData(
        messagesQueryKey('c1'),
        history(message('m1', 'first')),
      );
      queryClient.setQueryData<PinnedMessages>(pinsQueryKey('c1'), {
        messages: [],
      });
      listMessages.mockResolvedValue({
        messages: [message('m2', 'while away'), message('m1', 'first')],
        nextCursor: null,
      });
      ackWith({ ok: true });

      render(queryClient);

      await waitFor(() =>
        expect(
          queryClient.getQueryData<MessageHistory>(messagesQueryKey('c1'))
            ?.pages[0]?.messages,
        ).toEqual([message('m2', 'while away'), message('m1', 'first')]),
      );
      expect(listMessages).toHaveBeenCalledWith('c1');
      expect(queryClient.getQueryState(pinsQueryKey('c1'))?.isInvalidated).toBe(
        true,
      );
    });

    it('does not fetch again when nothing was cached', () => {
      ackWith({ ok: true });

      render(new QueryClient());

      expect(listMessages).not.toHaveBeenCalled();
    });

    it('does not catch up when the subscription is refused', () => {
      const queryClient = new QueryClient();
      queryClient.setQueryData(
        messagesQueryKey('c1'),
        history(message('m1', 'first')),
      );
      ackWith({ ok: false, message: 'No access' });

      const { result } = render(queryClient);

      expect(listMessages).not.toHaveBeenCalled();
      expect(result.current).toBe('No access');
    });

    it('forgets history windows when the channel is left', () => {
      const queryClient = new QueryClient();
      queryClient.setQueryData(messageWindowQueryKey('c1', 'old'), history());

      const { unmount } = render(queryClient);
      unmount();

      expect(
        queryClient.getQueryData(messageWindowQueryKey('c1', 'old')),
      ).toBeUndefined();
    });
  });
});
