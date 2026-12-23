import { describe, expect, it } from 'vitest';
import {
  tabElementId,
  tabIndexAfterKey,
  tabPanelElementId,
} from './TabList.utils';

describe('tabIndexAfterKey', () => {
  it.each([
    ['ArrowDown', 1, 2],
    ['ArrowRight', 1, 2],
    ['ArrowUp', 1, 0],
    ['ArrowLeft', 1, 0],
    ['Home', 2, 0],
    ['End', 0, 2],
  ])('moves on %s from %i to %i', (key, from, to) => {
    expect(tabIndexAfterKey(key, from, 3)).toBe(to);
  });

  it('wraps around at both ends', () => {
    expect(tabIndexAfterKey('ArrowDown', 2, 3)).toBe(0);
    expect(tabIndexAfterKey('ArrowUp', 0, 3)).toBe(2);
  });

  it('ignores other keys', () => {
    expect(tabIndexAfterKey('Enter', 0, 3)).toBeNull();
  });
});

describe('element ids', () => {
  it('differ between a tab and its panel', () => {
    expect(tabElementId('settings', 'voice')).toBe('settings-tab-voice');
    expect(tabPanelElementId('settings', 'voice')).toBe('settings-panel-voice');
  });
});
