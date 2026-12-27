import { describe, expect, it } from 'vitest';
import { parseConfig } from './config.js';

describe('parseConfig', () => {
  it('has no dev server unless one is given', () => {
    expect(parseConfig({ apiUrl: 'https://api.guildcore.gg' }, {})).toEqual({
      apiUrl: 'https://api.guildcore.gg/',
      devServerUrl: null,
    });
    expect(
      parseConfig(
        { apiUrl: 'http://localhost:3000' },
        { GUILDCORE_DEV_SERVER_URL: 'http://localhost:5200' },
      ).devServerUrl,
    ).toBe('http://localhost:5200/');
  });

  it.each([
    {},
    null,
    { apiUrl: 'localhost:3000' },
    { apiUrl: 'file:///etc/passwd' },
    { apiUrl: 1 },
  ])('rejects %j', (value) => {
    expect(() => parseConfig(value, {})).toThrow(
      'The API address must be an http(s) URL',
    );
  });
});
