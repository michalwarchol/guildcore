import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChannelTyping } from './use-channel-typing';

type Handler = (payload: never) => void;

const handlers = new Map<string, Set<Handler>>();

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

function fire(event: string, payload?: unknown): void {
  act(() => {
    for (const handler of handlers.get(event) ?? []) {
      (handler as (value: unknown) => void)(payload);
    }
  });
}

function author(id: string, displayName: string) {
  return { id, username: id, displayName, avatarUrl: null };
}

function started(channelId: string, id: string, displayName: string) {
  return { channelId, typing: true, user: author(id, displayName) };
}

describe('useChannelTyping', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    handlers.clear();
    socket.on.mockImplementation((event: string, handler: Handler) => {
      const set = handlers.get(event) ?? new Set<Handler>();
      set.add(handler);
      handlers.set(event, set);
    });
    socket.off.mockImplementation((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lists other members typing in this channel only', () => {
    const { result } = renderHook(() => useChannelTyping('c1', 'me'));

    fire('channel.typing', started('c1', 'mina', 'Mina Cole'));
    fire('channel.typing', started('c1', 'me', 'Me'));
    fire('channel.typing', started('c2', 'ivo', 'Ivo Park'));
    fire('channel.typing', started('c1', 'ivo', 'Ivo Park'));

    expect(result.current).toEqual([
      { id: 'mina', displayName: 'Mina Cole', avatarUrl: null },
      { id: 'ivo', displayName: 'Ivo Park', avatarUrl: null },
    ]);
  });

  it('drops a typer on stop and when their message arrives', () => {
    const { result } = renderHook(() => useChannelTyping('c1', 'me'));
    fire('channel.typing', started('c1', 'mina', 'Mina Cole'));
    fire('channel.typing', started('c1', 'ivo', 'Ivo Park'));

    fire('channel.typing', { channelId: 'c1', typing: false, userId: 'mina' });
    expect(result.current.map((user) => user.id)).toEqual(['ivo']);

    fire('message.created', { channelId: 'c1', author: author('ivo', 'Ivo') });
    expect(result.current).toEqual([]);
  });

  it('expires typers whose heartbeat stops arriving', () => {
    const { result } = renderHook(() => useChannelTyping('c1', 'me'));
    fire('channel.typing', started('c1', 'mina', 'Mina Cole'));

    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    fire('channel.typing', started('c1', 'mina', 'Mina Cole'));
    act(() => {
      vi.advanceTimersByTime(5_999);
    });
    expect(result.current).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toEqual([]);
  });

  it('clears everyone on reconnect and on channel switch', () => {
    const { result, rerender } = renderHook(
      ({ channelId }) => useChannelTyping(channelId, 'me'),
      { initialProps: { channelId: 'c1' } },
    );
    fire('channel.typing', started('c1', 'mina', 'Mina Cole'));
    fire('connect');
    expect(result.current).toEqual([]);

    fire('channel.typing', started('c1', 'mina', 'Mina Cole'));
    rerender({ channelId: 'c2' });
    expect(result.current).toEqual([]);
    expect(handlers.get('channel.typing')?.size).toBe(1);
  });
});
