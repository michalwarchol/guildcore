import { contextBridge, ipcRenderer } from 'electron';

type LayoutMap = Iterable<[code: string, character: string]>;

/** What each key types; null when the browser does not tell. */
async function keyboardLayout(): Promise<Record<string, string> | null> {
  const { keyboard } = navigator as unknown as {
    keyboard?: { getLayoutMap: () => Promise<LayoutMap> };
  };
  try {
    return keyboard ? Object.fromEntries(await keyboard.getLayoutMap()) : null;
  } catch {
    return null;
  }
}

function watchKey(code: string, onHeld: (held: boolean) => void): () => void {
  let stopped = false;
  const listener = (_event: unknown, held: boolean): void => onHeld(held);
  const failed = (error: unknown): void => {
    console.error('Could not follow the push-to-talk key', error);
  };
  ipcRenderer.on('voice-key:held', listener);
  void keyboardLayout()
    .then((layout) =>
      stopped ? undefined : ipcRenderer.invoke('voice-key:watch', code, layout),
    )
    .catch(failed);
  return () => {
    // Only once: a later call would stop the watch that came after this one.
    if (stopped) {
      return;
    }
    stopped = true;
    ipcRenderer.removeListener('voice-key:held', listener);
    ipcRenderer.invoke('voice-key:stop').catch(failed);
  };
}

function keyReach(): 'everywhere' | 'with-permission' | 'x11-apps' {
  if (process.platform === 'darwin') {
    return 'with-permission';
  }
  return process.platform === 'linux' &&
    process.env.XDG_SESSION_TYPE === 'wayland'
    ? 'x11-apps'
    : 'everywhere';
}

// The whole of what the page may ask of the system. apps/web/src/desktop.ts
// describes it for the web app.
contextBridge.exposeInMainWorld('guildcoreDesktop', {
  beginSteam: () => ipcRenderer.invoke('steam:begin'),
  openSteam: (url: string) => ipcRenderer.invoke('steam:open', url),
  watchKey,
  canWatchKey: async (code: string) =>
    ipcRenderer.invoke('voice-key:known', code, await keyboardLayout()),
  keyReach: keyReach(),
});
