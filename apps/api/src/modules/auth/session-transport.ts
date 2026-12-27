import type { Request, Response } from 'express';
import {
  CSRF_COOKIE,
  csrfCookieOptions,
  generateOpaqueToken,
  isSecureCookie,
  readCookie,
  SESSION_COOKIE,
  sessionCookieOptions,
} from './session-token';

/**
 * Where the desktop app's own pages run. No website can have this origin. The
 * browser's cookies are not sent from it, so the desktop app carries its
 * session token in headers instead.
 */
export const DESKTOP_ORIGIN = 'app://guildcore';

/** Gives the desktop app a new session token; empty when it was signed out. */
export const SESSION_HEADER = 'X-Guildcore-Session';

const BEARER = /^Bearer ([A-Za-z0-9_-]+)$/;

export function readBearerToken(
  authorization: string | undefined,
): string | undefined {
  return BEARER.exec(authorization ?? '')?.[1];
}

export function readSessionToken(request: Request): string | undefined {
  return (
    readBearerToken(request.header('authorization')) ??
    (request.cookies?.[SESSION_COOKIE] as string | undefined)
  );
}

/** The session token of a Socket.IO handshake. */
export function readHandshakeToken(headers: {
  authorization?: string;
  cookie?: string;
}): string | undefined {
  return (
    readBearerToken(headers.authorization) ??
    readCookie(headers.cookie, SESSION_COOKIE)
  );
}

/** Hands a new session to the client. */
export function writeSession(
  request: Request,
  response: Response,
  apiUrl: string,
  token: string,
): void {
  if (usesHeaders(request)) {
    response.setHeader(SESSION_HEADER, token);
    return;
  }
  writeAuthCookies(response, apiUrl, token);
}

/** Replaces the token of a session that goes on. */
export function writeRotatedSession(
  request: Request,
  response: Response,
  apiUrl: string,
  token: string,
): void {
  if (usesHeaders(request)) {
    response.setHeader(SESSION_HEADER, token);
    return;
  }
  response.cookie(
    SESSION_COOKIE,
    token,
    sessionCookieOptions(isSecureCookie(apiUrl)),
  );
}

export function clearSession(
  request: Request,
  response: Response,
  apiUrl: string,
): void {
  if (usesHeaders(request)) {
    response.setHeader(SESSION_HEADER, '');
    return;
  }
  const secure = isSecureCookie(apiUrl);
  response.clearCookie(SESSION_COOKIE, sessionCookieOptions(secure));
  response.clearCookie(CSRF_COOKIE, csrfCookieOptions(secure));
}

export function writeAuthCookies(
  response: Response,
  apiUrl: string,
  sessionToken: string,
): void {
  const secure = isSecureCookie(apiUrl);
  response.cookie(SESSION_COOKIE, sessionToken, sessionCookieOptions(secure));
  response.cookie(
    CSRF_COOKIE,
    generateOpaqueToken(),
    csrfCookieOptions(secure),
  );
}

function usesHeaders(request: Request): boolean {
  return (
    request.header('origin') === DESKTOP_ORIGIN ||
    readBearerToken(request.header('authorization')) !== undefined
  );
}
