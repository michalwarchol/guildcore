import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getVoiceSession, leaveVoice } from '../voice/voice-session';
import {
  applyVoiceParticipants,
  guildVoiceQueryKey,
  joinVoiceChannel,
  type GuildVoice,
} from './voice';

vi.mock('livekit-client', () => ({}));

const ada = { userId: 'ada', joinedAt: '2026-01-01T00:00:00.000Z' };
const bea = { userId: 'bea', joinedAt: '2026-01-01T00:01:00.000Z' };

describe('applyVoiceParticipants', () => {
  function apply(
    current: GuildVoice | undefined,
    participants: (typeof ada)[],
  ) {
    const client = new QueryClient();
    if (current) {
      client.setQueryData(guildVoiceQueryKey('guild-1'), current);
    }
    applyVoiceParticipants(client, {
      guildId: 'guild-1',
      channelId: 'raid',
      participants,
    });
    return client.getQueryData<GuildVoice>(guildVoiceQueryKey('guild-1'));
  }

  const lobby = { channelId: 'lobby', participants: [bea] };

  it('replaces the whole list of the channel only', () => {
    expect(
      apply({ channels: [lobby, { channelId: 'raid', participants: [ada] }] }, [
        ada,
        bea,
      ]),
    ).toEqual({
      channels: [lobby, { channelId: 'raid', participants: [ada, bea] }],
    });
  });

  it('drops a channel everyone left', () => {
    expect(
      apply(
        { channels: [lobby, { channelId: 'raid', participants: [ada] }] },
        [],
      ),
    ).toEqual({ channels: [lobby] });
  });

  it('waits for the first load', () => {
    expect(apply(undefined, [ada])).toBeUndefined();
  });
});

describe('joinVoiceChannel', () => {
  afterEach(() => {
    leaveVoice();
    vi.unstubAllGlobals();
  });

  it.each([
    [403, 'You cannot join this voice channel.'],
    [404, 'That voice channel is no longer available.'],
    [429, 'Too many attempts. Wait a moment and try again.'],
    [503, 'Voice is not available right now.'],
    [500, 'Could not connect to voice. Try again.'],
  ])('words a %i response', async (status, notice) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ message: 'no' }, { status })),
    );
    await joinVoiceChannel({ id: 'raid', guildId: 'guild-1', name: 'Raid' });
    expect(getVoiceSession()).toMatchObject({ status: 'idle', notice });
  });
});
