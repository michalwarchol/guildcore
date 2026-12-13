import { afterEach, describe, expect, it } from 'vitest';
import {
  reloadPreferences,
  setPreferences,
} from '../../preferences/preferences';
import { formatMessageTime } from './format-message-time';

const iso = new Date(2026, 11, 12, 20, 5).toISOString();

describe('formatMessageTime', () => {
  afterEach(() => {
    localStorage.clear();
    reloadPreferences();
  });

  it('follows the chosen clock', () => {
    setPreferences({ timeFormat: '12h' });
    expect(formatMessageTime(iso, 'en-GB')).toMatch(/8:05\s?pm/i);

    setPreferences({ timeFormat: '24h' });
    expect(formatMessageTime(iso, 'en-US')).toMatch(/20:05/);
  });
});
