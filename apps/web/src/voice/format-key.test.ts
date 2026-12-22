import { expect, it } from 'vitest';
import { formatKey } from './format-key';

it.each([
  ['KeyV', 'V'],
  ['Digit5', '5'],
  ['ControlRight', 'Right Ctrl'],
  ['AltLeft', 'Left Alt'],
  ['Backquote', '`'],
  ['Space', 'Space'],
  ['CapsLock', 'Caps Lock'],
  ['Numpad0', 'Numpad 0'],
  ['F8', 'F8'],
])('names %s', (code, label) => {
  expect(formatKey(code)).toBe(label);
});
