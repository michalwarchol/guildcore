import { join, sep } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { contentSecurityPolicy, uiFile } from './app-protocol.js';

vi.mock('electron', () => ({ net: {}, protocol: {} }));

const root = join(sep, 'opt', 'guildcore', 'web');

describe('uiFile', () => {
  it('finds built files', () => {
    expect(uiFile(root, '/assets/index-1.js')).toBe(
      join(root, 'assets', 'index-1.js'),
    );
  });

  it.each(['/', '/login', '/app/settings', '/app/guilds/1/settings/'])(
    'starts the web app for the route %s',
    (path) => {
      expect(uiFile(root, path)).toBe(join(root, 'index.html'));
    },
  );

  it.each([
    '/../secret.txt',
    '/%2e%2e/secret.txt',
    '/..%2f..%2fsecret.txt',
    '/assets/../../web-secret/a.txt',
    '/../web-secret/a.txt',
    '/%00.js',
    '/%zz',
  ])('refuses %s', (path) => {
    expect(uiFile(root, path)).toBeNull();
  });
});

describe('contentSecurityPolicy', () => {
  it('allows only encrypted connections to a released API', () => {
    const policy = contentSecurityPolicy('https://api.guildcore.gg/');
    expect(policy).toContain("script-src 'self';");
    expect(policy).toContain("connect-src 'self' https: wss:;");
    expect(policy).not.toMatch(/\b(http|ws):/);
  });

  it('allows a local setup without encryption', () => {
    expect(contentSecurityPolicy('http://localhost:3000/')).toContain(
      "connect-src 'self' https: wss: http: ws:;",
    );
  });
});
