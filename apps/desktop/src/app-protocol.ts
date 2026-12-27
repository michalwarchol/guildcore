import { stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { net, protocol } from 'electron';
import type { DesktopConfig } from './config.js';
import { APP_HOST, APP_SCHEME } from './security-policy.js';

/** Must run before Electron is ready. */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

/** Answers the app's own address from the built UI, or from Vite. */
export function serveApp(uiRoot: string, config: DesktopConfig): void {
  protocol.handle(APP_SCHEME, (request) => {
    const url = new URL(request.url);
    if (url.host !== APP_HOST) {
      return new Response(null, { status: 404 });
    }
    return config.devServerUrl
      ? net.fetch(
          new URL(url.pathname + url.search, config.devServerUrl).href,
          {
            // Vite picks pages or modules by it. The rest, such as Origin, would
            // make this a cross-origin request.
            headers: { Accept: request.headers.get('Accept') ?? '*/*' },
          },
        )
      : serveFile(uiRoot, url.pathname, contentSecurityPolicy(config.apiUrl));
  });
}

async function serveFile(
  uiRoot: string,
  pathname: string,
  policy: string,
): Promise<Response> {
  const file = uiFile(uiRoot, pathname);
  if (!file || !(await isFile(file))) {
    return new Response(null, { status: 404 });
  }
  const { body, headers } = await net.fetch(pathToFileURL(file).href);
  const withPolicy = new Headers(headers);
  withPolicy.set('Content-Security-Policy', policy);
  withPolicy.set('X-Content-Type-Options', 'nosniff');
  return new Response(body, { headers: withPolicy });
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/**
 * The file for a path, or null when it would leave the UI folder. Paths
 * without an extension are routes of the web app, which start at index.html.
 */
export function uiFile(uiRoot: string, pathname: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (path.includes('\0')) {
    return null;
  }
  const file = join(uiRoot, path);
  if (file !== uiRoot && !file.startsWith(uiRoot + sep)) {
    // `join` may keep the trailing separator of the folder itself.
    return file === uiRoot + sep ? join(uiRoot, 'index.html') : null;
  }
  return extname(file) === '' ? join(uiRoot, 'index.html') : file;
}

/** Scripts come only from the app. Voice servers and images can be anywhere. */
export function contentSecurityPolicy(apiUrl: string): string {
  const api = new URL(apiUrl);
  // A plain http API means a local setup, where voice and storage are too.
  const local = api.protocol === 'http:';
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https:${local ? ' http:' : ''}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    `connect-src 'self' https: wss:${local ? ' http: ws:' : ''}`,
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}
