/** The app's own pages. The API knows this origin; see session-transport.ts. */
export const APP_SCHEME = 'app';
export const APP_HOST = 'guildcore';
export const APP_URL = `${APP_SCHEME}://${APP_HOST}/`;

const STEAM_LOGIN = 'https://steamcommunity.com/openid/login';

/** Whether a URL is one of the app's pages, the only ones the window shows. */
export function isAppUrl(value: string): boolean {
  const url = URL.parse(value);
  return url?.protocol === `${APP_SCHEME}:` && url.host === APP_HOST;
}

/** Whether a URL may be handed to the operating system's browser. */
export function canOpenExternally(value: string): boolean {
  const url = URL.parse(value);
  return url !== null && ['http:', 'https:'].includes(url.protocol);
}

/** Whether a URL is Steam's own sign-in page. */
export function isSteamLogin(value: string): boolean {
  const url = URL.parse(value);
  return (
    url !== null &&
    url.username === '' &&
    url.password === '' &&
    `${url.origin}${url.pathname}` === STEAM_LOGIN
  );
}

export type PermissionQuery = {
  permission: string;
  requestingUrl: string;
  /** The kinds of media asked for; only set for the `media` permission. */
  mediaTypes?: readonly string[];
};

/** Only the app's pages get permissions, and only those they use. */
export function isPermissionAllowed({
  permission,
  requestingUrl,
  mediaTypes = [],
}: PermissionQuery): boolean {
  if (!isAppUrl(requestingUrl)) {
    return false;
  }
  if (permission === 'media') {
    return (
      mediaTypes.length > 0 && mediaTypes.every((type) => type === 'audio')
    );
  }
  return permission === 'clipboard-sanitized-write';
}
