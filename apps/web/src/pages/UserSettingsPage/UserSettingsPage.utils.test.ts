import type { UseQueryResult } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { readTab, toLoadable } from './UserSettingsPage.utils';

describe('readTab', () => {
  it('reads a known tab', () => {
    expect(readTab('voice')).toBe('voice');
  });

  it.each([null, '', 'billing'])(
    'falls back to the profile for %j',
    (value) => {
      expect(readTab(value)).toBe('profile');
    },
  );
});

describe('toLoadable', () => {
  it('keeps the data next to a failed refetch', () => {
    const query = {
      data: ['kept'],
      isPending: false,
      isError: true,
    } as UseQueryResult<string[]>;

    expect(toLoadable(query)).toEqual({
      data: ['kept'],
      loading: false,
      failed: true,
    });
  });
});
