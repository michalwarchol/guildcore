import { describe, expect, it } from 'vitest';
import { APP_PAGE, resolvePage } from './app-pages';

const html = 'text/html,application/xhtml+xml,*/*;q=0.8';

describe('resolvePage', () => {
  it.each(['/', '/?ref=friend'])('serves the landing page for %s', (url) => {
    expect(resolvePage(url, html, false)).toBe(url);
  });

  it.each(['/', '/?ref=friend', '/index.html'])(
    'never serves the landing page to the desktop app for %s',
    (url) => {
      expect(resolvePage(url, html, true)).toBe(APP_PAGE);
    },
  );

  it.each([
    '/app',
    '/login',
    '/app/settings',
    '/app/guilds/1/settings/',
    '/app?inviteToken=a.b',
  ])('serves the web app for %s', (url) => {
    expect(resolvePage(url, html, false)).toBe(APP_PAGE);
    expect(resolvePage(url, html, true)).toBe(APP_PAGE);
  });

  it('leaves files and scripts alone', () => {
    expect(resolvePage('/robots.txt', html, false)).toBe('/robots.txt');
    expect(resolvePage('/@vite/client', '*/*', false)).toBe('/@vite/client');
    expect(resolvePage('/src/main.tsx', '*/*', true)).toBe('/src/main.tsx');
    expect(resolvePage('/app', undefined, false)).toBe('/app');
  });
});
