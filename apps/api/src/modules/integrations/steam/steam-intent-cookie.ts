import type { CookieOptions, Request, Response } from 'express';
import { isSecureCookie } from '../../auth/session-token';
import { STEAM_INTENT_TTL_MS } from './steam-intents.service';

export const STEAM_INTENT_COOKIE = 'guildcore.steam_intent';

/**
 * Lax, so the browser sends it on the top-level redirect back from Steam;
 * scoped to the API, which is the only reader.
 */
function steamIntentCookieOptions(apiUrl: string): CookieOptions {
  return {
    httpOnly: true,
    secure: isSecureCookie(apiUrl),
    sameSite: 'lax',
    path: '/api/v1',
    maxAge: STEAM_INTENT_TTL_MS,
  };
}

export function writeSteamIntentCookie(
  response: Response,
  apiUrl: string,
  token: string,
): void {
  response.cookie(STEAM_INTENT_COOKIE, token, steamIntentCookieOptions(apiUrl));
}

export function clearSteamIntentCookie(
  response: Response,
  apiUrl: string,
): void {
  const { maxAge: _maxAge, ...options } = steamIntentCookieOptions(apiUrl);
  response.clearCookie(STEAM_INTENT_COOKIE, options);
}

export function readSteamIntentCookie(request: Request): string | undefined {
  const value = (request.cookies as Record<string, unknown> | undefined)?.[
    STEAM_INTENT_COOKIE
  ];
  return typeof value === 'string' ? value : undefined;
}
