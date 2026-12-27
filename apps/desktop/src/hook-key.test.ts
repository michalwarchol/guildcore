import { UiohookKey } from 'uiohook-napi';
import { describe, expect, it, vi } from 'vitest';
import { hookKeys, keySource, type KeyboardLayout } from './hook-key.js';

// Only the numbers are needed, so the native part is not loaded.
vi.mock('node-gyp-build', () => ({ default: () => ({}) }));

const us: Record<string, string> = {
  ...Object.fromEntries(
    'abcdefghijklmnopqrstuvwxyz'
      .split('')
      .map((letter) => [`Key${letter.toUpperCase()}`, letter]),
  ),
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
};
const azerty = {
  ...us,
  KeyQ: 'a',
  KeyA: 'q',
  KeyW: 'z',
  KeyZ: 'w',
  KeyM: ',',
  Semicolon: 'm',
  Comma: ';',
  Minus: ')',
  Quote: 'ù',
};
const german = { ...us, KeyY: 'z', KeyZ: 'y', Semicolon: 'ö', Slash: '-' };
const british = { ...us, Backslash: '#' };
const turkish = { ...us, KeyI: 'ı', Quote: 'i' };
const russian = { ...us, KeyV: 'м', Semicolon: 'ж' };

describe('hookKeys', () => {
  it.each([
    ['KeyV', UiohookKey.V],
    ['Digit0', UiohookKey[0]],
    ['F13', UiohookKey.F13],
    ['Numpad1', UiohookKey.Numpad1],
    ['Numpad1', UiohookKey.NumpadEnd],
    ['NumpadEnter', UiohookKey.NumpadEnter],
    ['ControlLeft', UiohookKey.Ctrl],
    ['AltRight', UiohookKey.AltRight],
    ['Space', UiohookKey.Space],
    ['ArrowLeft', UiohookKey.ArrowLeft],
    ['PageDown', UiohookKey.PageDown],
    ['Backquote', UiohookKey.Backquote],
  ])('knows %s', (code, key) => {
    expect(hookKeys(code, us, 'win32')).toContain(key);
    expect(hookKeys(code, null, 'linux')).toContain(key);
  });

  it.each(['', 'Fn', 'IntlBackslash', 'constructor', 'KeyÄ'])(
    'does not guess %j',
    (code) => {
      expect(hookKeys(code, us, 'win32')).toEqual([]);
      expect(hookKeys(code, us, 'darwin')).toEqual([]);
    },
  );

  it.each<[string, KeyboardLayout, string, number[]]>([
    ['AZERTY', azerty, 'KeyQ', [UiohookKey.A]],
    ['AZERTY', azerty, 'KeyM', [UiohookKey.Comma]],
    ['AZERTY', azerty, 'Semicolon', [UiohookKey.M]],
    ['AZERTY', azerty, 'Comma', []],
    ['German', german, 'KeyY', [UiohookKey.Z]],
    ['German', german, 'Slash', [UiohookKey.Minus]],
    ['German', german, 'Semicolon', []],
    ['British', british, 'KeyV', [UiohookKey.V]],
    ['British', british, 'Quote', []],
    ['Turkish', turkish, 'KeyI', [UiohookKey.I]],
    ['Turkish', turkish, 'Quote', []],
    ['Russian', russian, 'KeyV', [UiohookKey.V]],
    ['unknown', null, 'KeyV', []],
    ['unknown', null, 'F1', [UiohookKey.F1]],
  ])('follows the %s layout on Windows', (_name, layout, code, keys) => {
    expect(hookKeys(code, layout, 'win32')).toEqual(keys);
  });

  it.each(['ArrowLeft', 'AltRight', 'ControlRight', 'PageUp', 'F13'])(
    'does not trust %s under XWayland',
    (code) => {
      expect(hookKeys(code, us, 'xwayland')).toEqual([]);
      expect(hookKeys(code, us, 'linux')).toHaveLength(1);
    },
  );

  it.each([
    ['KeyV', UiohookKey.V],
    ['F1', UiohookKey.F1],
    ['F12', UiohookKey.F12],
    ['ControlLeft', UiohookKey.Ctrl],
    ['Numpad1', UiohookKey.Numpad1],
  ])('knows %s under XWayland', (code, key) => {
    expect(hookKeys(code, us, 'xwayland')).toContain(key);
  });

  it('goes by the place of a key elsewhere', () => {
    expect(hookKeys('KeyQ', azerty, 'linux')).toEqual([UiohookKey.Q]);
    expect(hookKeys('KeyQ', azerty, 'darwin')).toEqual([UiohookKey.Q]);
  });
});

describe('keySource', () => {
  it('tells XWayland from other systems', () => {
    const wayland = { XDG_SESSION_TYPE: 'wayland' };
    expect(keySource('linux', wayland)).toBe('xwayland');
    expect(keySource('linux', { XDG_SESSION_TYPE: 'x11' })).toBe('linux');
    expect(keySource('win32', wayland)).toBe('win32');
  });
});
