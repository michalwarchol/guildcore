export type SteamAttempt = {
  codeChallenge: string;
  port: number;
  state: string;
};

export type SteamAnswer =
  | { code: string; codeVerifier: string }
  /** `superseded` when the user started again before finishing. */
  | { outcome: 'cancelled' | 'failed' | 'superseded' };

/** What the desktop app offers its pages; see apps/desktop/src/preload.cts. */
export type DesktopBridge = {
  /** Starts waiting for Steam's answer, and ends an earlier attempt. */
  beginSteam: () => Promise<SteamAttempt>;
  /** Opens Steam in the system browser and resolves once it answers. */
  openSteam: (url: string) => Promise<SteamAnswer>;
  /**
   * Reports whether a key (`KeyboardEvent.code`) is held while any app has
   * focus, as far as `keyReach` goes. Returns a function that stops it.
   */
  watchKey: (code: string, onHeld: (held: boolean) => void) => () => void;
  /** Whether `watchKey` can tell this key apart; if not, it reports nothing. */
  canWatchKey: (code: string) => Promise<boolean>;
  /**
   * Where `watchKey` sees the key. On macOS the user has to allow it. Wayland
   * shows it only while an X11 app has focus.
   */
  keyReach: 'everywhere' | 'with-permission' | 'x11-apps';
};

declare global {
  interface Window {
    guildcoreDesktop?: DesktopBridge;
  }
}

/** Undefined in a browser. */
export function desktopBridge(): DesktopBridge | undefined {
  return window.guildcoreDesktop;
}
