// Shared by build.mjs and dev.mjs. The UI is apps/web, built with its own Vite.
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const desktopRoot = join(import.meta.dirname, '..');
export const webRoot = join(desktopRoot, '../web');

/** Makes apps/web leave out its landing page; see its vite.config.ts. */
export const UI_MODE = 'desktop';

const vitePath = createRequire(join(webRoot, 'package.json')).resolve('vite');
export const vite = await import(pathToFileURL(vitePath).href);

/** Gives the app and its UI the same addresses. */
export async function configure() {
  const apiUrl = process.env.GUILDCORE_API_URL || 'http://localhost:3000';
  const webUrl = process.env.GUILDCORE_WEB_URL || 'http://localhost:5173';
  // Vite prefers these over the web app's own .env file.
  process.env.VITE_API_URL = apiUrl.replace(/\/$/, '');
  process.env.VITE_WEB_URL = webUrl;
  const dist = join(desktopRoot, 'dist');
  await mkdir(dist, { recursive: true });
  await writeFile(join(dist, 'config.json'), JSON.stringify({ apiUrl }));
}
