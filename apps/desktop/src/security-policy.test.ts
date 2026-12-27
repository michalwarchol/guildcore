import { describe, expect, it } from 'vitest';
import {
  canOpenExternally,
  isAppUrl,
  isPermissionAllowed,
  isSteamLogin,
} from './security-policy.js';

describe('isAppUrl', () => {
  it.each(['app://guildcore/', 'app://guildcore/app?guild=1'])(
    'accepts %s',
    (url) => {
      expect(isAppUrl(url)).toBe(true);
    },
  );

  it.each([
    'app://other/',
    'app://guildcore.example.com/',
    'app://guildcore@example.com/',
    'http://guildcore/',
    'http://localhost:5173/',
    'https://steamcommunity.com/openid/login',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,hi',
    '',
  ])('refuses %s', (url) => {
    expect(isAppUrl(url)).toBe(false);
  });
});

describe('canOpenExternally', () => {
  it.each(['https://steamcommunity.com/id/x', 'http://localhost:9000/a.png'])(
    'allows %s',
    (url) => {
      expect(canOpenExternally(url)).toBe(true);
    },
  );

  it.each([
    'app://guildcore/',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'steam://run/1',
    'smb://host/share',
    'about:blank',
    '',
  ])('blocks %s', (url) => {
    expect(canOpenExternally(url)).toBe(false);
  });
});

describe('isSteamLogin', () => {
  it('accepts the sign-in page', () => {
    expect(
      isSteamLogin('https://steamcommunity.com/openid/login?openid.mode=x'),
    ).toBe(true);
  });

  it.each([
    'http://steamcommunity.com/openid/login',
    'https://steamcommunity.com.example.com/openid/login',
    'https://steamcommunity.com@example.com/openid/login',
    'https://user@steamcommunity.com/openid/login',
    'https://steamcommunity.com/linkfilter/?url=https://example.com',
    'file:///openid/login',
    '',
  ])('refuses %s', (url) => {
    expect(isSteamLogin(url)).toBe(false);
  });
});

describe('isPermissionAllowed', () => {
  const requestingUrl = 'app://guildcore/app';

  it('allows the app to use the microphone and write the clipboard', () => {
    expect(
      isPermissionAllowed({
        permission: 'media',
        requestingUrl,
        mediaTypes: ['audio'],
      }),
    ).toBe(true);
    expect(
      isPermissionAllowed({
        permission: 'clipboard-sanitized-write',
        requestingUrl,
      }),
    ).toBe(true);
  });

  it.each([[['video']], [['audio', 'video']], [['unknown']], [[]]])(
    'refuses media of types %j',
    (mediaTypes) => {
      expect(
        isPermissionAllowed({ permission: 'media', requestingUrl, mediaTypes }),
      ).toBe(false);
    },
  );

  it.each(['geolocation', 'clipboard-read', 'openExternal', 'notifications'])(
    'refuses %s',
    (permission) => {
      expect(isPermissionAllowed({ permission, requestingUrl })).toBe(false);
    },
  );

  it.each(['https://steamcommunity.com/', 'http://localhost:3000/', ''])(
    'refuses the microphone to %s',
    (other) => {
      expect(
        isPermissionAllowed({
          permission: 'media',
          requestingUrl: other,
          mediaTypes: ['audio'],
        }),
      ).toBe(false);
    },
  );
});
