import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Sounds from './sounds';

describe('playSound', () => {
  let sounds: typeof Sounds;
  const created: { url: string; currentTime: number }[] = [];
  const play = vi.fn(async () => undefined);

  beforeEach(async () => {
    created.length = 0;
    play.mockClear();
    vi.stubGlobal(
      'Audio',
      class {
        currentTime = 0;
        play = play;
        url: string;
        constructor(url: string) {
          this.url = url;
          created.push(this);
        }
      },
    );
    // The players are module state: every test starts without any.
    vi.resetModules();
    sounds = await import('./sounds');
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each(['voice-join', 'voice-leave', 'mute', 'unmute'] as const)(
    'plays the file of %s',
    async (name) => {
      await sounds.playSound(name);
      expect(created).toHaveLength(1);
      expect(created[0].url).toContain(`/${name}.wav`);
      expect(play).toHaveBeenCalledTimes(1);
    },
  );

  it('starts the same sound over when repeated', async () => {
    await sounds.playSound('mute');
    created[0].currentTime = 0.1;
    await sounds.playSound('mute');
    expect(created).toHaveLength(1);
    expect(created[0].currentTime).toBe(0);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('ignores a browser that blocks sound', async () => {
    play.mockRejectedValueOnce(new Error('NotAllowedError'));
    await expect(sounds.playSound('mute')).resolves.toBeUndefined();
  });
});
