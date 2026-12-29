import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  ipcMain,
  powerMonitor,
  session,
  shell,
  systemPreferences,
} from 'electron';
import { registerAppScheme, serveApp } from './app-protocol.js';
import { readConfig } from './config.js';
import { hookKeys, keySource, type KeyboardLayout } from './hook-key.js';
import { keyPermission, KeyWatcher } from './key-watcher.js';
import { installMenu } from './menu.js';
import { isAppUrl } from './security-policy.js';
import {
  attachSession,
  openTokenStore,
  systemEncryption,
} from './session-token.js';
import { SteamBrowser } from './steam-browser.js';
import {
  APP_ICON,
  focusWindow,
  openWindow,
  restrictPermissions,
} from './window.js';

async function start(): Promise<void> {
  // Read first, so a bad setting stops the app before a window opens.
  const config = readConfig(
    join(import.meta.dirname, 'config.json'),
    process.env,
  );
  registerAppScheme();

  app.on('second-instance', focusWindow);
  app.on('window-all-closed', () => {
    // On macOS an app stays in the Dock until the user quits it.
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  await app.whenReady();
  app.dock?.setIcon(APP_ICON);
  installMenu();
  serveApp(join(import.meta.dirname, 'web'), config);
  restrictPermissions(session.defaultSession);
  attachSession(
    session.defaultSession,
    config.apiUrl,
    await openTokenStore(
      join(app.getPath('userData'), 'session'),
      config.apiUrl,
      systemEncryption,
    ),
  );
  handleSteam();
  handleVoiceKey();
  openWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      openWindow();
    }
  });
}

function handleSteam(): void {
  const steam = new SteamBrowser((url) => shell.openExternal(url));
  app.on('will-quit', () => steam.cancel());

  ipcMain.handle('steam:begin', (event) => {
    assertOwnPage(event);
    return steam.begin();
  });
  ipcMain.handle('steam:open', async (event, url: unknown) => {
    assertOwnPage(event);
    if (typeof url !== 'string') {
      throw new TypeError('Expected an address');
    }
    const answer = await steam.open(url);
    if (!('outcome' in answer && answer.outcome === 'superseded')) {
      focusWindow();
    }
    return answer;
  });
}

/** Tells the page whether its push-to-talk key is held, and nothing else. */
function handleVoiceKey(): void {
  const watcher = new KeyWatcher(
    // Loaded on first use, so a system without it can still run the app.
    async () => (await import('uiohook-napi')).uIOhook,
    keyPermission(process.platform, (prompt) =>
      systemPreferences.isTrustedAccessibilityClient(prompt),
    ),
  );
  const source = keySource(process.platform, process.env);
  const findKeys = (code: unknown, layout: unknown): readonly number[] => {
    if (typeof code !== 'string' || code.length > 32) {
      throw new TypeError('Expected a key');
    }
    return hookKeys(code, readLayout(layout), source);
  };
  const stop = (): void => watcher.stop();
  const release = (): void => watcher.release();

  ipcMain.handle('voice-key:watch', (event, code: unknown, layout: unknown) => {
    assertOwnPage(event);
    const { sender } = event;
    return watcher.watch(findKeys(code, layout), (held) => {
      if (!sender.isDestroyed()) {
        sender.send('voice-key:held', held);
      }
    });
  });
  ipcMain.handle('voice-key:known', (event, code: unknown, layout: unknown) => {
    assertOwnPage(event);
    return findKeys(code, layout).length > 0;
  });
  ipcMain.handle('voice-key:stop', (event) => {
    assertOwnPage(event);
    watcher.stop();
  });

  // A page that goes away cannot stop the watch itself.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument) {
        watcher.stop();
      }
    });
    contents.on('render-process-gone', stop);
    contents.on('destroyed', stop);
  });
  app.on('will-quit', stop);
  // The key may be released where the hook cannot see it.
  powerMonitor.on('lock-screen', release);
  powerMonitor.on('suspend', release);
}

function readLayout(value: unknown): KeyboardLayout {
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(
        Object.entries(value).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      )
    : null;
}

function assertOwnPage({ senderFrame }: Electron.IpcMainInvokeEvent): void {
  if (!senderFrame || !isAppUrl(senderFrame.url)) {
    throw new Error('Refused: not a page of the app');
  }
}

if (app.requestSingleInstanceLock()) {
  start().catch((error: unknown) => {
    console.error(error);
    app.exit(1);
  });
} else {
  app.quit();
}
