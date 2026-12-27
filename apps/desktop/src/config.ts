import { readFileSync } from 'node:fs';

export type DesktopConfig = {
  apiUrl: string;
  /** Vite's address during development; null when the UI is built in. */
  devServerUrl: string | null;
};

/** Reads the file the build scripts write next to the built UI. */
export function readConfig(
  file: string,
  env: NodeJS.ProcessEnv,
): DesktopConfig {
  return parseConfig(JSON.parse(readFileSync(file, 'utf8')), env);
}

export function parseConfig(
  value: unknown,
  env: NodeJS.ProcessEnv,
): DesktopConfig {
  const apiUrl =
    typeof value === 'object' && value !== null && 'apiUrl' in value
      ? value.apiUrl
      : undefined;
  const devServerUrl = env.GUILDCORE_DEV_SERVER_URL;
  return {
    apiUrl: httpUrl('The API address', apiUrl),
    devServerUrl: devServerUrl
      ? httpUrl('GUILDCORE_DEV_SERVER_URL', devServerUrl)
      : null,
  };
}

function httpUrl(name: string, value: unknown): string {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`${name} must be an http(s) URL, got "${String(value)}"`);
  }
  return url.href;
}
