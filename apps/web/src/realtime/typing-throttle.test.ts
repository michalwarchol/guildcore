import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTypingThrottle } from './typing-throttle';

describe('createTypingThrottle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup() {
    const onStart = vi.fn();
    const onStop = vi.fn();
    const throttle = createTypingThrottle({
      onStart,
      onStop,
      heartbeatMs: 3_000,
      idleMs: 5_000,
    });
    return { onStart, onStop, throttle };
  }

  it('starts once on the first keystroke, not on every keystroke', () => {
    const { onStart, throttle } = setup();
    throttle.update('h');
    throttle.update('he');
    throttle.update('hey');
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('sends a heartbeat while typing continues', () => {
    const { onStart, throttle } = setup();
    throttle.update('h');
    vi.advanceTimersByTime(2_000);
    throttle.update('he');
    vi.advanceTimersByTime(1_000);
    expect(onStart).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(3_000);
    expect(onStart).toHaveBeenCalledTimes(3);
  });

  it('stops after the idle delay since the last keystroke', () => {
    const { onStart, onStop, throttle } = setup();
    throttle.update('h');
    vi.advanceTimersByTime(4_000);
    throttle.update('he');
    vi.advanceTimersByTime(4_999);
    expect(onStop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onStop).toHaveBeenCalledTimes(1);

    onStart.mockClear();
    vi.advanceTimersByTime(10_000);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('stops when the draft is cleared, and ignores whitespace-only drafts', () => {
    const { onStart, onStop, throttle } = setup();
    throttle.update('   ');
    expect(onStart).not.toHaveBeenCalled();
    throttle.update('hi');
    throttle.update('');
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('stops at most once until typing starts again', () => {
    const { onStart, onStop, throttle } = setup();
    throttle.stop();
    expect(onStop).not.toHaveBeenCalled();
    throttle.update('hi');
    throttle.stop();
    throttle.stop();
    expect(onStop).toHaveBeenCalledTimes(1);
    throttle.update('again');
    expect(onStart).toHaveBeenCalledTimes(2);
  });
});
