import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SteamBrowser, type SteamAttempt } from './steam-browser.js';

const STEAM = 'https://steamcommunity.com/openid/login?openid.mode=x';

describe('SteamBrowser', () => {
  const openExternal = vi.fn((_url: string) => Promise.resolve());
  let steam: SteamBrowser;

  beforeEach(() => {
    vi.clearAllMocks();
    steam = new SteamBrowser(openExternal);
  });

  afterEach(() => steam.cancel());

  function answer(
    { port }: SteamAttempt,
    params: Record<string, string>,
    path = '/steam',
  ): Promise<Response> {
    const query = new URLSearchParams(params).toString();
    return fetch(`http://127.0.0.1:${port}${path}?${query}`);
  }

  it('opens Steam and returns the code with the secret behind the challenge', async () => {
    const attempt = await steam.begin();
    const result = steam.open(STEAM);

    const page = await answer(attempt, { state: attempt.state, code: 'abc' });

    expect(openExternal).toHaveBeenCalledWith(STEAM);
    expect(await page.text()).toContain('You can return to Guildcore');
    const received = await result;
    expect(received).toMatchObject({ code: 'abc' });
    const verifier = 'codeVerifier' in received ? received.codeVerifier : '';
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(
      attempt.codeChallenge,
    );
    await expect(answer(attempt, { state: attempt.state })).rejects.toThrow();
  });

  it('ignores answers that are not for this attempt', async () => {
    const attempt = await steam.begin();
    const result = steam.open(STEAM);

    const wrong = await answer(attempt, { state: 'guess', code: 'evil' });
    const elsewhere = await answer(attempt, { state: attempt.state }, '/other');
    await answer(attempt, { state: attempt.state, outcome: 'cancelled' });

    expect([wrong.status, elsewhere.status]).toEqual([404, 404]);
    await expect(result).resolves.toEqual({ outcome: 'cancelled' });
  });

  it('ends an attempt when the user starts again', async () => {
    const first = await steam.begin();
    const result = steam.open(STEAM);

    const second = await steam.begin();

    await expect(result).resolves.toEqual({ outcome: 'superseded' });
    expect(second.state).not.toBe(first.state);
  });

  it('opens nothing but the Steam sign-in page', async () => {
    await steam.begin();

    await expect(steam.open('https://evil.example/')).rejects.toThrow(
      'Not a Steam sign-in address',
    );
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('stops listening when the browser cannot be opened', async () => {
    openExternal.mockRejectedValueOnce(new Error('no browser'));
    const attempt = await steam.begin();

    await expect(steam.open(STEAM)).rejects.toThrow('no browser');
    await expect(answer(attempt, { state: attempt.state })).rejects.toThrow();
  });
});
