import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Choice from './microphone-choice';

const headset = { deviceId: 'headset', label: 'Headset' };

describe('microphone choice', () => {
  let choice: typeof Choice;

  async function load(stored?: string): Promise<void> {
    localStorage.clear();
    if (stored !== undefined) {
      localStorage.setItem('guildcore.microphone', stored);
    }
    vi.resetModules();
    choice = await import('./microphone-choice');
  }

  beforeEach(() => load());

  it('is the default one until another is chosen', () => {
    expect(choice.getMicrophoneChoice()).toBeNull();
  });

  it('is kept in this browser', async () => {
    choice.chooseMicrophone(headset);
    await load(localStorage.getItem(choice.MICROPHONE_KEY) ?? '');
    expect(choice.getMicrophoneChoice()).toEqual(headset);
    choice.chooseMicrophone(null);
    expect(localStorage.getItem(choice.MICROPHONE_KEY)).toBeNull();
  });

  it.each(['{not json', '"text"', '{"deviceId":5,"label":"x"}', '{}'])(
    'ignores unreadable storage: %s',
    async (stored) => {
      await load(stored);
      expect(choice.getMicrophoneChoice()).toBeNull();
    },
  );

  describe('opening', () => {
    const missing = Object.assign(new Error(), {
      name: 'OverconstrainedError',
    });
    const open = vi.fn(async (_constraints: { deviceId: unknown }) => 'opened');
    const devices = () => open.mock.calls.map(([{ deviceId }]) => deviceId);

    beforeEach(() => open.mockClear());

    it('uses the default microphone without a choice', async () => {
      await choice.openChosenMicrophone(open);
      expect(devices()).toEqual([{ ideal: 'default' }]);
    });

    it('insists on the chosen one', async () => {
      choice.chooseMicrophone(headset);
      await choice.openChosenMicrophone(open);
      expect(devices()).toEqual([{ exact: 'headset' }]);
    });

    it('falls back when the chosen one is not connected', async () => {
      choice.chooseMicrophone(headset);
      open.mockRejectedValueOnce(missing);
      await expect(choice.openChosenMicrophone(open)).resolves.toBe('opened');
      expect(devices()).toEqual([{ exact: 'headset' }, { ideal: 'default' }]);
      expect(choice.getMicrophoneChoice()).toEqual(headset);
    });

    it('does not ask twice when refused', async () => {
      choice.chooseMicrophone(headset);
      open.mockRejectedValueOnce(
        Object.assign(new Error(), { name: 'NotAllowedError' }),
      );
      await expect(choice.openChosenMicrophone(open)).rejects.toThrow();
      expect(open).toHaveBeenCalledOnce();
    });
  });

  it('follows another tab', () => {
    const listener = vi.fn();
    choice.trackMicrophoneChoice();
    choice.subscribeMicrophoneChoice(listener);
    localStorage.setItem(choice.MICROPHONE_KEY, JSON.stringify(headset));
    window.dispatchEvent(
      new StorageEvent('storage', { key: choice.MICROPHONE_KEY }),
    );
    expect(choice.getMicrophoneChoice()).toEqual(headset);
    expect(listener).toHaveBeenCalledOnce();
  });
});
