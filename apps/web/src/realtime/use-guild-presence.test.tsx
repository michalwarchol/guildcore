import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  guildMembersQueryKey,
  type GuildMember,
  type GuildMemberList,
} from '../api/guilds';
import { useGuildPresence } from './use-guild-presence';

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

function member(id: string, displayName: string): GuildMember {
  return {
    id,
    username: id,
    displayName,
    avatarUrl: null,
    joinedAt: '2026-01-01T00:00:00.000Z',
    tier: 'member',
  };
}

function fire(event: string, payload?: unknown): void {
  act(() => {
    for (const handler of handlers.get(event) ?? []) {
      (handler as (value: unknown) => void)(payload);
    }
  });
}

function emitted(event: string): unknown[][] {
  return socket.emit.mock.calls.filter((call) => call[0] === event);
}

function setup(guildId = 'guild-1') {
  const client = new QueryClient();
  client.setQueryData<GuildMemberList>(guildMembersQueryKey('guild-1'), {
    ownerId: 'ada',
    canManageMembers: false,
    viewerTier: 'member',
    online: [member('ada', 'Ada')],
    offline: [member('bea', 'Bea')],
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useGuildPresence(guildId), { wrapper });
  const ids = () => {
    const list = client.getQueryData<GuildMemberList>(
      guildMembersQueryKey('guild-1'),
    );
    return {
      online: list?.online.map((entry) => entry.id),
      offline: list?.offline.map((entry) => entry.id),
    };
  };
  return { client, hook, ids };
}

describe('useGuildPresence', () => {
  beforeEach(() => {
    handlers.clear();
    release.mockClear();
    socket.connected = true;
    socket.emit.mockReset();
    socket.on.mockReset();
    socket.on.mockImplementation((event: string, handler: Handler) => {
      const set = handlers.get(event) ?? new Set<Handler>();
      set.add(handler);
      handlers.set(event, set);
    });
    socket.off.mockImplementation((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    });
  });

  it('joins the guild room and leaves it on unmount', () => {
    const { hook } = setup();
    expect(emitted('guild.subscribe')[0]?.[1]).toEqual({ guildId: 'guild-1' });

    hook.unmount();
    expect(emitted('guild.unsubscribe')).toEqual([
      ['guild.unsubscribe', { guildId: 'guild-1' }],
    ]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('moves members between online and offline', () => {
    const { ids } = setup();

    fire('user.presence_changed', {
      guildId: 'guild-1',
      userId: 'bea',
      status: 'online',
    });
    expect(ids()).toEqual({ online: ['ada', 'bea'], offline: [] });

    fire('user.presence_changed', {
      guildId: 'guild-1',
      userId: 'ada',
      status: 'offline',
    });
    expect(ids()).toEqual({ online: ['bea'], offline: ['ada'] });
  });

  it('ignores changes announced for another guild', () => {
    const { client, ids } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');

    fire('user.presence_changed', {
      guildId: 'guild-2',
      userId: 'bea',
      status: 'online',
    });
    expect(ids()).toEqual({ online: ['ada'], offline: ['bea'] });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reloads the list for a member it does not know', () => {
    const { client } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');

    fire('user.presence_changed', {
      guildId: 'guild-1',
      userId: 'newcomer',
      status: 'online',
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: guildMembersQueryKey('guild-1'),
    });
  });

  it('reloads the list after a reconnect, once the room is joined', () => {
    const { client } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const firstAck = emitted('guild.subscribe')[0]?.[2] as Ack;
    act(() => firstAck({ ok: true }));
    expect(invalidate).not.toHaveBeenCalled();

    fire('connect');
    const ack = emitted('guild.subscribe')[1]?.[2] as Ack;
    act(() => ack({ ok: true }));
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: guildMembersQueryKey('guild-1'),
    });
  });

  it('does nothing without a guild', () => {
    setup('');
    expect(socket.on).not.toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalled();
  });
});
