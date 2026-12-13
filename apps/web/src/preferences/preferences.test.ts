import { afterEach, describe, expect, it } from 'vitest';
import {
  PREFERENCES_KEY,
  defaultPreferences,
  getPreferences,
  hour12Option,
  reloadPreferences,
  setPreferences,
} from './preferences';

describe('preferences', () => {
  afterEach(() => {
    localStorage.clear();
    reloadPreferences();
  });

  it('falls back to defaults for missing or unknown values', () => {
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ timeFormat: '13h', density: 'compact' }),
    );
    reloadPreferences();

    expect(getPreferences()).toEqual({
      ...defaultPreferences,
      density: 'compact',
    });
  });

  it('ignores unreadable storage', () => {
    localStorage.setItem(PREFERENCES_KEY, '{not json');
    reloadPreferences();

    expect(getPreferences()).toEqual(defaultPreferences);
  });

  it('stores changes and mirrors them onto the document', () => {
    setPreferences({ density: 'compact', motion: 'reduce' });

    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? '')).toEqual({
      ...defaultPreferences,
      density: 'compact',
      motion: 'reduce',
    });
    expect(document.documentElement.dataset.density).toBe('compact');
    expect(document.documentElement.dataset.motion).toBe('reduce');

    setPreferences({ motion: 'system' });
    expect(document.documentElement.dataset.motion).toBeUndefined();
  });

  it('maps the time format to hour12', () => {
    expect(hour12Option()).toBeUndefined();
    setPreferences({ timeFormat: '12h' });
    expect(hour12Option()).toBe(true);
    setPreferences({ timeFormat: '24h' });
    expect(hour12Option()).toBe(false);
  });
});
