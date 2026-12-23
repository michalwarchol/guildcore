import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { deny, installFakeMicrophone } from '../test/fake-microphone';
import { useMicrophones } from './use-microphones';

const headset = { deviceId: 'headset', label: 'Headset' };
const webcam = { deviceId: 'webcam', label: 'Webcam' };

describe('useMicrophones', () => {
  let fake: ReturnType<typeof installFakeMicrophone>;

  beforeEach(() => {
    fake = installFakeMicrophone();
  });

  it('asks for nothing by itself, then lists real devices once allowed', async () => {
    const { result } = renderHook(() => useMicrophones());
    await act(async () => undefined);
    expect(fake.getUserMedia).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ microphones: [], allowed: false });

    await act(() => result.current.allow());
    expect(result.current).toMatchObject({
      microphones: [headset, webcam],
      allowed: true,
    });
    expect(fake.tracks[0].stop).toHaveBeenCalled();
  });

  it('follows devices that come and go', async () => {
    fake.named = true;
    const { result } = renderHook(() => useMicrophones());
    await waitFor(() => expect(result.current.allowed).toBe(true));
    act(() => fake.changeDevices([webcam]));
    await waitFor(() => expect(result.current.microphones).toEqual([webcam]));
  });

  it('keeps the names when the browser hides them again', async () => {
    const { result } = renderHook(() => useMicrophones());
    await act(() => result.current.allow());
    fake.named = false;
    await act(() => result.current.refresh());
    expect(result.current.microphones).toEqual([headset, webcam]);
  });

  it.each([
    ['NotAllowedError', 'blocked'],
    ['NotFoundError', 'missing'],
    ['NotReadableError', 'failed'],
  ])('explains %s as %s', async (name, problem) => {
    fake.getUserMedia.mockRejectedValue(deny(name));
    const { result } = renderHook(() => useMicrophones());
    await act(() => result.current.allow());
    expect(result.current).toMatchObject({ allowed: false, problem });
  });

  it('works without media devices, as on an insecure page', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });
    const { result } = renderHook(() => useMicrophones());
    await act(() => result.current.allow());
    expect(result.current.problem).toBe('failed');
  });
});
