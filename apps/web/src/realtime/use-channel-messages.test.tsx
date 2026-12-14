import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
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
});
