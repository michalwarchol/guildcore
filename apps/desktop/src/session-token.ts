import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { safeStorage, type Session } from 'electron';

const SESSION_HEADER = 'x-guildcore-session';

export type TokenStore = {
  get: () => string | null;
  /** Null signs out. */
  set: (token: string | null) => void;
};

/** Encrypts with a key the operating system keeps. */
export type Encryption = {
  available: () => Promise<boolean>;
  encrypt: (text: string) => Promise<Buffer>;
  decrypt: (data: Buffer) => Promise<string>;
};

export const systemEncryption: Encryption = {
  async available() {
    // Without a keyring Linux falls back to a fixed key, which hides nothing.
    if (
      process.platform === 'linux' &&
      safeStorage.getSelectedStorageBackend() === 'basic_text'
    ) {
      return false;
    }
    return safeStorage.isAsyncEncryptionAvailable();
  },
  encrypt: (text) => safeStorage.encryptStringAsync(text),
  decrypt: async (data) => (await safeStorage.decryptStringAsync(data)).result,
};

/**
 * Keeps the session token for one API, encrypted in a file. Without a system
 * keyring it stays in memory, and the user signs in again after a restart.
 */
export async function openTokenStore(
  file: string,
  apiUrl: string,
  encryption: Encryption,
): Promise<TokenStore> {
  const { origin } = new URL(apiUrl);
  const persistent = await encryption.available();
  if (!persistent) {
    console.warn('No system keyring: the session ends when the app closes');
  }
  let token = persistent ? await load(file, origin, encryption) : null;
  let writing = Promise.resolve();

  return {
    get: () => token,
    set(next) {
      if (next === token) {
        return;
      }
      token = next;
      if (!persistent) {
        return;
      }
      // One at a time, so the newest token is written last.
      writing = writing
        .then(() => save(file, origin, next, encryption))
        .catch((error: unknown) => {
          console.error('Could not store the session', error);
        });
    },
  };
}

async function load(
  file: string,
  origin: string,
  encryption: Encryption,
): Promise<string | null> {
  try {
    const stored: unknown = JSON.parse(
      await encryption.decrypt(await readFile(file)),
    );
    return typeof stored === 'object' &&
      stored !== null &&
      'origin' in stored &&
      stored.origin === origin &&
      'token' in stored &&
      typeof stored.token === 'string'
      ? stored.token
      : null;
  } catch {
    // Missing, or written with a key that is gone: the user signs in again.
    return null;
  }
}

async function save(
  file: string,
  origin: string,
  token: string | null,
  encryption: Encryption,
): Promise<void> {
  if (token === null) {
    await rm(file, { force: true });
    return;
  }
  const data = await encryption.encrypt(JSON.stringify({ origin, token }));
  await writeFile(`${file}.tmp`, data, { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

/**
 * Adds the session token to requests to the API, and takes new ones out of
 * its answers. The page never sees it, so a script there cannot leak it.
 */
export function attachSession(
  { webRequest }: Session,
  apiUrl: string,
  store: TokenStore,
): void {
  const filter = { urls: apiPatterns(apiUrl) };

  webRequest.onBeforeSendHeaders(filter, ({ requestHeaders }, callback) => {
    const token = store.get();
    callback({
      requestHeaders: token
        ? { ...requestHeaders, Authorization: `Bearer ${token}` }
        : requestHeaders,
    });
  });
  webRequest.onHeadersReceived(filter, ({ responseHeaders }, callback) => {
    const { token, headers } = takeSessionHeader(responseHeaders ?? {});
    if (token !== undefined) {
      store.set(token);
    }
    callback({ responseHeaders: headers });
  });
}

/** Every address of the API, including its sockets, and nothing else. */
export function apiPatterns(apiUrl: string): string[] {
  const { protocol, host } = new URL(apiUrl);
  const socketProtocol = protocol === 'https:' ? 'wss:' : 'ws:';
  return [`${protocol}//${host}/*`, `${socketProtocol}//${host}/*`];
}

/** The token is undefined without the header, and null after signing out. */
export function takeSessionHeader(headers: Record<string, string[]>): {
  token: string | null | undefined;
  headers: Record<string, string[]>;
} {
  let token: string | null | undefined;
  const rest: Record<string, string[]> = {};
  for (const [name, values] of Object.entries(headers)) {
    if (name.toLowerCase() === SESSION_HEADER) {
      token = values[0] || null;
    } else {
      rest[name] = values;
    }
  }
  return { token, headers: rest };
}
