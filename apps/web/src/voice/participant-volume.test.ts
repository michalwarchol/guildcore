import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Volume from './participant-volume';

describe('participant volume', () => {
  let volume: typeof Volume;

  async function load(stored?: string): Promise<void> {
    // The volumes are module state: every load starts from storage.
    vi.resetModules();
    localStorage.clear();
    if (stored !== undefined) {
      localStorage.setItem('guildcore.voice-volumes', stored);
    }
    volume = await import('./participant-volume');
  }

  beforeEach(() => load());

  afterEach(() => vi.restoreAllMocks());

  it('is full until changed and is remembered', async () => {
    expect(volume.getParticipantVolume('bea')).toBe(100);
    volume.setParticipantVolume('bea', 40);
    expect(volume.getParticipantVolume('bea')).toBe(40);

    await load(localStorage.getItem(volume.VOLUMES_KEY) ?? '');
    expect(volume.getParticipantVolume('bea')).toBe(40);
    expect(volume.getParticipantVolume('cid')).toBe(100);
  });

  it('forgets people who are back at full volume', () => {
    volume.setParticipantVolume('bea', 40);
    volume.setParticipantVolume('bea', 100);
    expect(volume.getParticipantVolume('bea')).toBe(100);
    expect(localStorage.getItem(volume.VOLUMES_KEY)).toBe('{}');
  });

  it('stays between silent and full', () => {
    volume.setParticipantVolume('bea', -5);
    expect(volume.getParticipantVolume('bea')).toBe(0);
    volume.setParticipantVolume('bea', 150);
    expect(volume.getParticipantVolume('bea')).toBe(100);
  });

  it.each(['{not json', 'null', '7'])('ignores unusable %s', async (stored) => {
    await load(stored);
    expect(volume.getParticipantVolumes().size).toBe(0);
  });

  it('keeps only usable stored volumes', async () => {
    await load('{"ann":30,"bea":-1,"cid":500,"dan":"20","eve":null}');
    expect([...volume.getParticipantVolumes()]).toEqual([['ann', 30]]);
  });

  it('still applies when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    volume.setParticipantVolume('bea', 40);
    expect(volume.getParticipantVolume('bea')).toBe(40);
  });

  it('follows a change made in another tab', () => {
    const listener = vi.fn();
    volume.trackParticipantVolumes();
    volume.subscribeParticipantVolumes(listener);
    localStorage.setItem(volume.VOLUMES_KEY, '{"bea":25}');
    window.dispatchEvent(
      new StorageEvent('storage', { key: volume.VOLUMES_KEY }),
    );
    expect(listener).toHaveBeenCalledOnce();
    expect(volume.getParticipantVolume('bea')).toBe(25);
  });
});
