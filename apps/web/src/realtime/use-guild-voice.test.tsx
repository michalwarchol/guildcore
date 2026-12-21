import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  guildMembersQueryKey,
  type GuildMember,
  type GuildMemberList,
} from '../api/guilds';
import { guildVoiceQueryKey, type GuildVoice } from '../api/voice';
import { useGuildVoiceSocket } from './use-guild-voice';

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
  client.setQueryData<GuildVoice>(guildVoiceQueryKey('guild-1'), {
    channels: [],
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useGuildVoiceSocket(guildId), { wrapper });
  const voice = () =>
    client.getQueryData<GuildVoice>(guildVoiceQueryKey('guild-1'));
  return { client, hook, voice };
}

describe('useGuildVoiceSocket', () => {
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

  const raid = {
    channelId: 'raid',
    participants: [{ userId: 'ada', joinedAt: '2026-01-01T00:00:00.000Z' }],
  };

  it('shows who joined and left', () => {
    const { voice } = setup();
    fire('voice.participants_changed', { guildId: 'guild-1', ...raid });
    expect(voice()).toEqual({ channels: [raid] });

    fire('voice.participants_changed', {
      guildId: 'guild-1',
      channelId: 'raid',
      participants: [],
    });
    expect(voice()).toEqual({ channels: [] });
  });

  it('ignores changes in another guild', () => {
    const { voice } = setup();
    fire('voice.participants_changed', { guildId: 'guild-2', ...raid });
    expect(voice()).toEqual({ channels: [] });
  });

  it('reloads members when it hears about someone unknown', () => {
    const { client } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    fire('voice.participants_changed', { guildId: 'guild-1', ...raid });
    expect(invalidate).not.toHaveBeenCalled();

    fire('voice.participants_changed', {
      guildId: 'guild-1',
      channelId: 'raid',
      participants: [
        { userId: 'newcomer', joinedAt: '2026-01-01T00:00:00.000Z' },
      ],
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: guildMembersQueryKey('guild-1'),
    });
  });

  it('reloads the list each time the room is joined, but not when refused', () => {
    const { client } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const refused = emitted('guild.subscribe')[0]?.[2] as Ack;
    act(() => refused({ ok: false }));
    expect(invalidate).not.toHaveBeenCalled();

    fire('connect');
    const joined = emitted('guild.subscribe')[1]?.[2] as Ack;
    act(() => joined({ ok: true }));
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: guildVoiceQueryKey('guild-1'),
    });
  });

  it('does nothing without a guild', () => {
    setup('');
    expect(socket.on).not.toHaveBeenCalled();
    expect(socket.emit).not.toHaveBeenCalled();
  });
});
