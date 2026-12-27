import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Session } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiPatterns,
  attachSession,
  openTokenStore,
  takeSessionHeader,
  type Encryption,
} from './session-token.js';

vi.mock('electron', () => ({ safeStorage: {} }));

const API = 'http://localhost:3000/';

const encryption: Encryption = {
  available: () => Promise.resolve(true),
  encrypt: (text) =>
    Promise.resolve(Buffer.from(Buffer.from(text).toString('base64'))),
  decrypt: (data) =>
    Promise.resolve(Buffer.from(data.toString(), 'base64').toString()),
};

describe('openTokenStore', () => {
  let folder: string;
  let file: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'guildcore-token-'));
    file = join(folder, 'session');
  });

  afterEach(() => rm(folder, { recursive: true }));

  it('keeps the newest token, encrypted, for the next start', async () => {
    const store = await openTokenStore(file, API, encryption);
    store.set('first');
    store.set('second');
    expect(store.get()).toBe('second');

    await vi.waitFor(async () => {
      const next = await openTokenStore(file, API, encryption);
      expect(next.get()).toBe('second');
    });
    expect(await readFile(file, 'utf8')).not.toContain('second');
  });

  it('forgets the token after signing out', async () => {
    const store = await openTokenStore(file, API, encryption);
    store.set('token');
    store.set(null);

    expect(store.get()).toBeNull();
    await vi.waitFor(() => expect(readFile(file)).rejects.toThrow('ENOENT'));
  });

  it('does not send a token to another API', async () => {
    const store = await openTokenStore(file, API, encryption);
    store.set('token');
    await vi.waitFor(() => readFile(file));

    const other = await openTokenStore(
      file,
      'https://api.guildcore.gg/',
      encryption,
    );
    expect(other.get()).toBeNull();
  });

  it('writes nothing without a system keyring', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = await openTokenStore(file, API, {
      ...encryption,
      available: () => Promise.resolve(false),
    });
    store.set('token');

    expect(store.get()).toBe('token');
    await expect(readFile(file)).rejects.toThrow('ENOENT');
  });
});

describe('attachSession', () => {
  it('covers the API and its sockets only', () => {
    expect(apiPatterns(API)).toEqual([
      'http://localhost:3000/*',
      'ws://localhost:3000/*',
    ]);
    expect(apiPatterns('https://api.guildcore.gg/')).toEqual([
      'https://api.guildcore.gg/*',
      'wss://api.guildcore.gg/*',
    ]);
  });

  it('adds the current token, and leaves requests alone without one', () => {
    const webRequest = {
      onBeforeSendHeaders: vi.fn(),
      onHeadersReceived: vi.fn(),
    };
    let token: string | null = null;
    attachSession({ webRequest } as unknown as Session, API, {
      get: () => token,
      set: (next) => {
        token = next;
      },
    });
    const send = webRequest.onBeforeSendHeaders.mock.calls[0][1];
    const receive = webRequest.onHeadersReceived.mock.calls[0][1];
    const callback = vi.fn();

    send({ requestHeaders: { A: '1' } }, callback);
    expect(callback).toHaveBeenLastCalledWith({ requestHeaders: { A: '1' } });

    receive({ responseHeaders: { 'X-Guildcore-Session': ['new'] } }, callback);
    expect(callback).toHaveBeenLastCalledWith({ responseHeaders: {} });

    send({ requestHeaders: { A: '1' } }, callback);
    expect(callback).toHaveBeenLastCalledWith({
      requestHeaders: { A: '1', Authorization: 'Bearer new' },
    });
  });
});

describe('takeSessionHeader', () => {
  it('tells a new token, signing out and no change apart', () => {
    const other = { 'Content-Type': ['text/plain'] };
    expect(
      takeSessionHeader({ ...other, 'x-guildcore-session': ['new'] }),
    ).toEqual({ token: 'new', headers: other });
    expect(
      takeSessionHeader({ ...other, 'X-Guildcore-Session': [''] }),
    ).toEqual({ token: null, headers: other });
    expect(takeSessionHeader(other)).toEqual({
      token: undefined,
      headers: other,
    });
  });
});
