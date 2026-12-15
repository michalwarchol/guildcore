import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { unreadMentionsQueryKey, type UnreadMentions } from '../api/mentions';
import { useMentionsSocket } from './use-mentions-socket';

type Handler = (payload: never) => void;

const handlers = new Map<string, Set<Handler>>();

const socket = vi.hoisted(() => ({
  connected: true,
  on: vi.fn(),
  off: vi.fn(),
}));

const release = vi.hoisted(() => vi.fn());

vi.mock('./messages-socket', () => ({
  retainMessagesSocket: () => socket,
  releaseMessagesSocket: release,
}));

function fire(event: string, payload?: unknown): void {
  act(() => {
    for (const handler of handlers.get(event) ?? []) {
      (handler as (value: unknown) => void)(payload);
    }
  });
}

function setup(enabled = true) {
  const client = new QueryClient();
  client.setQueryData<UnreadMentions>(unreadMentionsQueryKey('guild-1'), {
    channels: [{ channelId: 'general', count: 1, oldestMessageId: 'm-1' }],
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useMentionsSocket(enabled), { wrapper });
  const counts = () =>
    client.getQueryData<UnreadMentions>(unreadMentionsQueryKey('guild-1'))
      ?.channels;
  return { client, hook, counts };
}

describe('useMentionsSocket', () => {
  beforeEach(() => {
    handlers.clear();
    release.mockClear();
    socket.on.mockImplementation((event: string, handler: Handler) => {
      const set = handlers.get(event) ?? new Set<Handler>();
      set.add(handler);
      handlers.set(event, set);
    });
    socket.off.mockImplementation((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    });
  });

  it('applies pushed counts to the guild they belong to', () => {
    const { counts } = setup();

    fire('mention.count', {
      guildId: 'guild-1',
      channelId: 'raids',
      count: 4,
      oldestMessageId: 'm-7',
    });
    fire('mention.count', {
      guildId: 'guild-1',
      channelId: 'general',
      count: 0,
      oldestMessageId: null,
    });

    expect(counts()).toEqual([
      { channelId: 'raids', count: 4, oldestMessageId: 'm-7' },
    ]);
  });

  it('reloads counts when the socket reconnects', () => {
    const { client } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');

    fire('connect');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['mentions'] });
  });

  it('lets go of the socket on unmount and does nothing when disabled', () => {
    const { hook } = setup();
    hook.unmount();
    expect(release).toHaveBeenCalledTimes(1);
    expect(handlers.get('mention.count')?.size ?? 0).toBe(0);

    socket.on.mockClear();
    setup(false);
    expect(socket.on).not.toHaveBeenCalled();
  });
});
