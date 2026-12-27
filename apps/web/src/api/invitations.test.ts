import { afterEach, describe, expect, it, vi } from 'vitest';
import { inviteLink } from './invitations';

describe('inviteLink', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('points at the address the web app is served from', () => {
    expect(inviteLink('abc_123')).toBe(
      `${window.location.origin}/app?inviteToken=abc_123`,
    );
  });

  it('points at the public web app from the desktop app', () => {
    vi.stubEnv('VITE_WEB_URL', 'https://guildcore.gg/');

    expect(inviteLink('abc_123')).toBe(
      'https://guildcore.gg/app?inviteToken=abc_123',
    );
  });
});
