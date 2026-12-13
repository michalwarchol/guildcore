import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MessageHistory } from '../api/message-cache';
import { messagesQueryKey, type Message } from '../api/messages';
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
});
