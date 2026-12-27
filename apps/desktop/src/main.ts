import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import { registerAppScheme, serveApp } from './app-protocol.js';
import { readConfig } from './config.js';
import { installMenu } from './menu.js';
import { isAppUrl } from './security-policy.js';
import {
  attachSession,
  openTokenStore,
  systemEncryption,
} from './session-token.js';
import { SteamBrowser } from './steam-browser.js';
import { focusWindow, openWindow, restrictPermissions } from './window.js';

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
