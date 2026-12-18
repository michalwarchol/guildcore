import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isChannelUnread,
  readStateQueryKey,
  type GuildReadState,
} from '../api/read-state';
import { useReadStateSocket } from './use-read-state-socket';

type Handler = (payload: never) => void;
type Ack = (result: { ok: boolean }) => void;

const handlers = new Map<string, Set<Handler>>();

const socket = vi.hoisted(() => ({
  connected: true,
  on: vi.fn(),
  off: vi.fn(),
  emit: vi.fn(),
}));

const release = vi.hoisted(() => vi.fn());

vi.mock('./messages-socket', () => ({
  retainMessagesSocket: () => socket,
  releaseMessagesSocket: release,
}));

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-01T10:00:05.000Z';
const OLD = 'aaaaaaaa-0000-4000-8000-000000000000';
const NEW = 'bbbbbbbb-0000-4000-8000-000000000000';

function fire(event: string, payload?: unknown): void {
  act(() => {
    for (const handler of handlers.get(event) ?? []) {
      (handler as (value: unknown) => void)(payload);
    }
  });
}

function setup(guildId = 'guild-1', cached = true) {
  const client = new QueryClient();
  if (cached) {
    client.setQueryData<GuildReadState>(readStateQueryKey('guild-1'), {
      channels: [
        {
          channelId: 'general',
          lastMessageId: OLD,
          lastMessageAt: T1,
          lastReadAt: T1,
          lastReadMessageId: OLD,
        },
      ],
    });
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useReadStateSocket(guildId, 'rowan'), {
    wrapper,
  });
  const general = () =>
    client.getQueryData<GuildReadState>(readStateQueryKey('guild-1'))
      ?.channels[0] ?? null;
  return { client, hook, general };
}

function emitted(event: string): unknown[][] {
  return socket.emit.mock.calls.filter((call) => call[0] === event);
}

describe('useReadStateSocket', () => {
  beforeEach(() => {
    handlers.clear();
    release.mockClear();
    socket.emit.mockReset();
    socket.on.mockImplementation((event: string, handler: Handler) => {
      const set = handlers.get(event) ?? new Set<Handler>();
      set.add(handler);
      handlers.set(event, set);
    });
    socket.off.mockImplementation((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    });
  });

  it('follows the open guild and leaves it on switch', () => {
    const { hook } = setup();
    expect(emitted('guild.subscribe')[0]?.[1]).toEqual({ guildId: 'guild-1' });

    hook.unmount();
    expect(emitted('guild.unsubscribe')).toEqual([
      ['guild.unsubscribe', { guildId: 'guild-1' }],
    ]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('reloads a cached state once the room is joined', () => {
    const { client } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const ack = emitted('guild.subscribe')[0]?.[2] as Ack;

    act(() => ack({ ok: true }));
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: readStateQueryKey('guild-1'),
    });
  });

  it('does not reload a state it is about to load for the first time', () => {
    const { client } = setup('guild-1', false);
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const ack = emitted('guild.subscribe')[0]?.[2] as Ack;

    act(() => ack({ ok: true }));
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('marks a channel unread when someone else posts in it', () => {
    const { general } = setup();
    fire('channel.activity', {
      guildId: 'guild-1',
      channelId: 'general',
      messageId: NEW,
      createdAt: T2,
      authorId: 'mina',
    });
    expect(isChannelUnread(general())).toBe(true);

    // Another tab read it.
    fire('channel.read', {
      guildId: 'guild-1',
      channelId: 'general',
      lastReadAt: T2,
      lastReadMessageId: NEW,
    });
    expect(isChannelUnread(general())).toBe(false);
  });

  it('ignores activity of another guild', () => {
    const { general } = setup();
    const before = general();
    fire('channel.activity', {
      guildId: 'guild-2',
      channelId: 'general',
      messageId: NEW,
      createdAt: T2,
      authorId: 'mina',
    });
    expect(general()).toBe(before);
  });

  it('does nothing without a guild', () => {
    socket.on.mockClear();
    setup('');
    expect(socket.on).not.toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalled();
  });
});
