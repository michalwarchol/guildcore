import { join } from 'node:path';
import { BrowserWindow, shell, type Session } from 'electron';
import {
  APP_URL,
  canOpenExternally,
  isAppUrl,
  isPermissionAllowed,
} from './security-policy.js';

/** On macOS the Dock shows it instead of the window; see main.ts. */
export const APP_ICON = join(import.meta.dirname, '../assets/icon.png');

export function openWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    show: false,
    icon: APP_ICON,
    // Hidden so the window looks like the web app; Alt reveals it.
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.once('ready-to-show', () => window.show());
  restrictNavigation(window);
  // Goes on to the login page when nobody is signed in.
  window.loadURL(new URL('/app', APP_URL).href).catch((error: unknown) => {
    console.error('Could not load the app', error);
  });
}

export function focusWindow(): void {
  const [window] = BrowserWindow.getAllWindows();
  if (!window) {
    return;
  }
  if (window.isMinimized()) {
    window.restore();
  }
  window.focus();
}

function restrictNavigation({ webContents }: BrowserWindow): void {
  webContents.on('will-navigate', (event) => {
    if (!isAppUrl(event.url)) {
      event.preventDefault();
    }
  });
  webContents.on('will-redirect', (event) => {
    if (!isAppUrl(event.url)) {
      event.preventDefault();
    }
  });
  webContents.setWindowOpenHandler(({ url }) => {
    if (canOpenExternally(url)) {
      shell.openExternal(url).catch((error: unknown) => {
        console.error('Could not open the link in a browser', error);
      });
    }
    return { action: 'deny' };
  });
}

export function restrictPermissions(session: Session): void {
  session.setPermissionRequestHandler(
    (_webContents, permission, callback, details) => {
      callback(
        isPermissionAllowed({
          permission,
          requestingUrl: details.requestingUrl,
          mediaTypes: 'mediaTypes' in details ? details.mediaTypes : undefined,
        }),
      );
    },
  );
  session.setPermissionCheckHandler(
    (_webContents, permission, requestingOrigin, details) =>
      isPermissionAllowed({
        permission,
        requestingUrl: requestingOrigin,
        mediaTypes: details.mediaType ? [details.mediaType] : undefined,
      }),
  );
}
