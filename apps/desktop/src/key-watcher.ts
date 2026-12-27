type KeyListener = (event: { keycode: number }) => void;

/** The part of uiohook-napi that is used here. */
export type KeyHook = {
  on(event: 'keydown', listener: KeyListener): unknown;
  on(event: 'keyup', listener: KeyListener): unknown;
  start: () => void;
  stop: () => void;
};

type Watch = {
  keys: readonly number[];
  held: boolean;
  onHeld: (held: boolean) => void;
};

/**
 * Follows one key, whichever app has focus. The system reports every key to
 * the hook, so it runs only during a watch, and other keys go no further.
 */
export class KeyWatcher {
  private current: Watch | null = null;
  private hook: KeyHook | null = null;
  private running = false;

  constructor(
    private readonly loadHook: () => Promise<KeyHook>,
    private readonly mayListen: () => boolean,
  ) {}

  /** Replaces an earlier watch. Without a hook, nothing is ever reported. */
  async watch(
    keys: readonly number[],
    onHeld: (held: boolean) => void,
  ): Promise<void> {
    this.stop();
    if (keys.length === 0 || !this.mayListen()) {
      return;
    }
    const watch: Watch = { keys, held: false, onHeld };
    this.current = watch;
    try {
      const hook = this.hook ?? (await this.loadHook());
      // Stopped or replaced while loading.
      if (this.current !== watch) {
        return;
      }
      if (!this.hook) {
        this.hook = hook;
        hook.on('keydown', ({ keycode }) => this.report(keycode, true));
        hook.on('keyup', ({ keycode }) => this.report(keycode, false));
      }
      hook.start();
      this.running = true;
    } catch (error) {
      console.warn('Push-to-talk works only while the app is focused', error);
      if (this.current === watch) {
        this.current = null;
      }
    }
  }

  stop(): void {
    this.release();
    this.current = null;
    if (this.running) {
      this.running = false;
      try {
        this.hook?.stop();
      } catch (error) {
        console.error('Could not stop listening for the key', error);
      }
    }
  }

  /** For when the key's own release may never be reported. */
  release(): void {
    this.setHeld(false);
  }

  private report(keycode: number, held: boolean): void {
    if (this.current?.keys.includes(keycode)) {
      this.setHeld(held);
    }
  }

  private setHeld(held: boolean): void {
    // A held key repeats.
    if (this.current && this.current.held !== held) {
      this.current.held = held;
      this.current.onHeld(held);
    }
  }
}

/**
 * Whether the system lets the app see keys meant for others. Only macOS asks
 * the user; the returned function makes it ask once, then only checks.
 */
export function keyPermission(
  platform: NodeJS.Platform,
  isTrusted: (prompt: boolean) => boolean,
): () => boolean {
  let asked = false;
  return () => {
    if (platform !== 'darwin') {
      return true;
    }
    const prompt = !asked;
    asked = true;
    return isTrusted(prompt);
  };
}
