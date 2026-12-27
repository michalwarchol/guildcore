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
