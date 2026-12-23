import { act, renderHook } from '@testing-library/react';
import { useLayoutEffect, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deny, installFakeMicrophone } from '../test/fake-microphone';
import { MAX_TEST_SECONDS, useMicrophoneTest } from './use-microphone-test';
import { silenceMicrophone } from './voice-session';

vi.mock('./voice-session', () => ({ silenceMicrophone: vi.fn() }));

describe('useMicrophoneTest', () => {
  let fake: ReturnType<typeof installFakeMicrophone>;
  const release = vi.fn();
  const onOpened = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.mocked(silenceMicrophone).mockResolvedValue(release);
    fake = installFakeMicrophone();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderTest = () => renderHook(() => useMicrophoneTest(onOpened));
  type Test = ReturnType<typeof renderTest>['result'];

  async function record(result: Test): Promise<void> {
    await act(() => result.current.start());
    await act(async () => result.current.finish());
  }

  it('records, plays at once and plays again', async () => {
    const { result } = renderTest();
    await act(() => result.current.start());
    expect(result.current.status).toBe('recording');
    expect(onOpened).toHaveBeenCalledOnce();
    expect(silenceMicrophone).toHaveBeenCalledOnce();

    await act(async () => result.current.finish());
    expect(result.current.status).toBe('playing');
    expect(fake.play).toHaveBeenCalledOnce();
    expect(fake.tracks[0].stop).toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();

    act(() => fake.players[0].onended?.());
    expect(result.current.status).toBe('recorded');
    expect(release).toHaveBeenCalledOnce();

    await act(() => result.current.replay());
    expect(result.current.status).toBe('playing');
    expect(silenceMicrophone).toHaveBeenCalledTimes(2);
    act(() => fake.players[0].onended?.());
    expect(release).toHaveBeenCalledTimes(2);
  });

  it('silences the call before it records', async () => {
    let silent: (letGo: () => void) => void = () => undefined;
    vi.mocked(silenceMicrophone).mockReturnValue(
      new Promise((resolve) => (silent = resolve)),
    );
    const { result } = renderTest();
    let started: Promise<void> = Promise.resolve();
    await act(async () => {
      started = result.current.start();
    });
    expect(fake.recorders).toHaveLength(0);
    await act(async () => {
      silent(release);
      await started;
    });
    expect(fake.recorders[0].state).toBe('recording');
  });

  it('counts the seconds and finishes by itself', async () => {
    const { result } = renderTest();
    await act(() => result.current.start());
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(result.current.seconds).toBe(5);
    await act(() => vi.advanceTimersByTimeAsync(MAX_TEST_SECONDS * 1000));
    expect(result.current.status).toBe('playing');
  });

  it('starts over during playback without giving the call its microphone', async () => {
    const { result } = renderTest();
    await record(result);
    await act(() => result.current.start());
    expect(result.current.status).toBe('recording');
    expect(fake.players[0].pause).toHaveBeenCalled();
    expect(fake.revokeUrl).toHaveBeenCalledWith('blob:recording');
    expect(release).not.toHaveBeenCalled();
    expect(silenceMicrophone).toHaveBeenCalledOnce();
  });

  it('explains a refusal and can try again', async () => {
    fake.getUserMedia.mockRejectedValueOnce(deny('NotAllowedError'));
    const { result } = renderTest();
    await act(() => result.current.start());
    expect(result.current).toMatchObject({
      status: 'idle',
      problem: 'blocked',
    });
    await act(() => result.current.start());
    expect(result.current).toMatchObject({
      status: 'recording',
      problem: null,
    });
  });

  it('offers Play again when the browser refuses to play', async () => {
    fake.play.mockRejectedValueOnce(deny('NotAllowedError'));
    const { result } = renderTest();
    await record(result);
    expect(result.current).toMatchObject({ status: 'recorded', problem: null });
    expect(release).toHaveBeenCalledOnce();
  });

  describe('when the user leaves', () => {
    it('closes a microphone that is allowed too late', async () => {
      let grant: (stream: ReturnType<typeof fake.openStream>) => void = () =>
        undefined;
      fake.getUserMedia.mockReturnValue(
        new Promise((resolve) => (grant = resolve)),
      );
      const { result, unmount } = renderTest();
      const started = result.current.start();
      unmount();
      grant(fake.openStream());
      await started;
      expect(fake.tracks[0].stop).toHaveBeenCalled();
      expect(fake.recorders).toHaveLength(0);
      expect(silenceMicrophone).not.toHaveBeenCalled();
    });

    it('is not left waiting when strict mode remounts it', async () => {
      const { result } = renderHook(
        () => {
          const test = useMicrophoneTest(onOpened);
          const started = useRef(false);
          // Runs between the two mounts of strict mode.
          useLayoutEffect(() => {
            if (!started.current) {
              started.current = true;
              void test.start();
            }
          });
          return test;
        },
        { reactStrictMode: true },
      );
      await act(async () => undefined);
      expect(result.current.status).toBe('idle');
    });

    it('drops a recording in progress', async () => {
      const { result, unmount } = renderTest();
      await act(() => result.current.start());
      unmount();
      await vi.advanceTimersByTimeAsync(0);
      expect(fake.tracks[0].stop).toHaveBeenCalled();
      expect(fake.players).toHaveLength(0);
      expect(release).toHaveBeenCalledOnce();
    });

    it('stops the playback', async () => {
      const { result, unmount } = renderTest();
      await record(result);
      unmount();
      expect(fake.players[0].pause).toHaveBeenCalled();
      expect(fake.revokeUrl).toHaveBeenCalledWith('blob:recording');
      expect(release).toHaveBeenCalledOnce();
    });
  });
});
