import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keyPermission, KeyWatcher } from './key-watcher.js';

const V = 47;
const B = 48;

class FakeHook extends EventEmitter {
  start = vi.fn();
  stop = vi.fn();
  press = (keycode: number) => this.emit('keydown', { keycode });
  letGo = (keycode: number) => this.emit('keyup', { keycode });
}

describe('KeyWatcher', () => {
  let hook: FakeHook;
  let watcher: KeyWatcher;
  const onHeld = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    hook = new FakeHook();
    watcher = new KeyWatcher(
      () => Promise.resolve(hook),
      () => true,
    );
  });

  it('reports only its own key, once per press', async () => {
    await watcher.watch([V], onHeld);
    hook.press(B);
    hook.letGo(B);
    expect(onHeld).not.toHaveBeenCalled();

    hook.press(V);
    hook.press(V);
    hook.letGo(V);
    expect(onHeld.mock.calls).toEqual([[true], [false]]);
  });

  it('lets go of the key and the hook when stopped', async () => {
    await watcher.watch([V], onHeld);
    hook.press(V);
    watcher.stop();
    watcher.stop();
    hook.press(V);

    expect(onHeld.mock.calls).toEqual([[true], [false]]);
    expect(hook.stop).toHaveBeenCalledOnce();
  });

  it('replaces an earlier watch', async () => {
    const onOther = vi.fn();
    await watcher.watch([V], onHeld);
    await watcher.watch([B], onOther);
    hook.press(V);
    hook.press(B);

    expect(onHeld).not.toHaveBeenCalled();
    expect(onOther.mock.calls).toEqual([[true]]);
    expect(hook.start).toHaveBeenCalledTimes(2);
    expect(hook.stop).toHaveBeenCalledOnce();
  });

  it('does not start when stopped while loading', async () => {
    const watching = watcher.watch([V], onHeld);
    watcher.stop();
    await watching;
    expect(hook.start).not.toHaveBeenCalled();
  });

  it('starts once when replaced while loading', async () => {
    const onOther = vi.fn();
    await Promise.all([
      watcher.watch([V], onHeld),
      watcher.watch([B], onOther),
    ]);
    hook.press(B);
    expect(hook.start).toHaveBeenCalledOnce();
    expect(onOther.mock.calls).toEqual([[true]]);
  });

  it('can release a key whose own release was lost', async () => {
    await watcher.watch([V], onHeld);
    hook.press(V);
    watcher.release();
    watcher.release();
    hook.press(V);
    expect(onHeld.mock.calls).toEqual([[true], [false], [true]]);
  });

  it('goes on without a hook that cannot start, and tries again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    hook.start.mockImplementationOnce(() => {
      throw new Error('no display');
    });
    await watcher.watch([V], onHeld);
    expect(warn).toHaveBeenCalled();
    watcher.stop();
    expect(hook.stop).not.toHaveBeenCalled();

    await watcher.watch([V], onHeld);
    hook.press(V);
    expect(onHeld.mock.calls).toEqual([[true]]);
  });

  it('does not listen without a key or permission', async () => {
    await watcher.watch([], onHeld);
    const refused = new KeyWatcher(
      () => Promise.resolve(hook),
      () => false,
    );
    await refused.watch([V], onHeld);
    expect(hook.start).not.toHaveBeenCalled();
  });
});

describe('keyPermission', () => {
  it('asks once on macOS, then only checks', () => {
    const isTrusted = vi.fn((_prompt: boolean) => false);
    const mayListen = keyPermission('darwin', isTrusted);
    expect(mayListen()).toBe(false);
    isTrusted.mockReturnValue(true);
    expect(mayListen()).toBe(true);
    expect(isTrusted.mock.calls).toEqual([[true], [false]]);
  });

  it('needs none elsewhere', () => {
    const isTrusted = vi.fn(() => false);
    expect(keyPermission('win32', isTrusted)()).toBe(true);
    expect(isTrusted).not.toHaveBeenCalled();
  });
});
