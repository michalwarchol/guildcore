/** What each key types, by `KeyboardEvent.code`; null when unknown. */
export type KeyboardLayout = Readonly<Record<string, string>> | null;

const LETTERS: Record<string, number> = {
  a: 0x1e,
  b: 0x30,
  c: 0x2e,
  d: 0x20,
  e: 0x12,
  f: 0x21,
  g: 0x22,
  h: 0x23,
  i: 0x17,
  j: 0x24,
  k: 0x25,
  l: 0x26,
  m: 0x32,
  n: 0x31,
  o: 0x18,
  p: 0x19,
  q: 0x10,
  r: 0x13,
  s: 0x1f,
  t: 0x14,
  u: 0x16,
  v: 0x2f,
  w: 0x11,
  x: 0x2d,
  y: 0x15,
  z: 0x2c,
};

/** Keys whose place in Windows depends on the layout, as on a US keyboard. */
const PUNCTUATION: Record<string, { key: number; types: string }> = {
  Backquote: { key: 0x29, types: '`' },
  Minus: { key: 0x0c, types: '-' },
  Equal: { key: 0x0d, types: '=' },
  BracketLeft: { key: 0x1a, types: '[' },
  BracketRight: { key: 0x1b, types: ']' },
  Backslash: { key: 0x2b, types: '\\' },
  Semicolon: { key: 0x27, types: ';' },
  Quote: { key: 0x28, types: "'" },
  Comma: { key: 0x33, types: ',' },
  Period: { key: 0x34, types: '.' },
  Slash: { key: 0x35, types: '/' },
};

/** The only punctuation that Windows numbers alike in every layout. */
const FIXED_PUNCTUATION: Record<string, number> = {
  ',': 0x33,
  '.': 0x34,
  '-': 0x0c,
};

/** The same in every layout. Two numbers: with and without Num Lock. */
const OTHER_KEYS: Record<string, readonly number[]> = {
  Digit1: [0x02],
  Digit2: [0x03],
  Digit3: [0x04],
  Digit4: [0x05],
  Digit5: [0x06],
  Digit6: [0x07],
  Digit7: [0x08],
  Digit8: [0x09],
  Digit9: [0x0a],
  Digit0: [0x0b],
  F1: [0x3b],
  F2: [0x3c],
  F3: [0x3d],
  F4: [0x3e],
  F5: [0x3f],
  F6: [0x40],
  F7: [0x41],
  F8: [0x42],
  F9: [0x43],
  F10: [0x44],
  F11: [0x57],
  F12: [0x58],
  F13: [0x5b],
  F14: [0x5c],
  F15: [0x5d],
  F16: [0x63],
  F17: [0x64],
  F18: [0x65],
  F19: [0x66],
  F20: [0x67],
  F21: [0x68],
  F22: [0x69],
  F23: [0x6a],
  F24: [0x6b],
  Numpad0: [0x52, 0xee52],
  Numpad1: [0x4f, 0xee4f],
  Numpad2: [0x50, 0xee50],
  Numpad3: [0x51, 0xee51],
  Numpad4: [0x4b, 0xee4b],
  Numpad5: [0x4c, 0xee4c, 0xe04c],
  Numpad6: [0x4d, 0xee4d],
  Numpad7: [0x47, 0xee47],
  Numpad8: [0x48, 0xee48],
  Numpad9: [0x49, 0xee49],
  NumpadDecimal: [0x53, 0xee53],
  NumpadMultiply: [0x37],
  NumpadAdd: [0x4e],
  NumpadSubtract: [0x4a],
  NumpadDivide: [0x0e35],
  NumpadEnter: [0x0e1c],
  ShiftLeft: [0x2a],
  ShiftRight: [0x36],
  ControlLeft: [0x1d],
  ControlRight: [0x0e1d],
  AltLeft: [0x38],
  AltRight: [0x0e38],
  MetaLeft: [0x0e5b],
  MetaRight: [0x0e5c],
  ContextMenu: [0x0e5d],
  Space: [0x39],
  Enter: [0x1c],
  Backspace: [0x0e],
  CapsLock: [0x3a],
  NumLock: [0x45],
  ScrollLock: [0x46],
  Pause: [0x0e45],
  Insert: [0x0e52],
  Delete: [0x0e53],
  Home: [0x0e47],
  End: [0x0e4f],
  PageUp: [0x0e49],
  PageDown: [0x0e51],
  ArrowUp: [0xe048],
  ArrowDown: [0xe050],
  ArrowLeft: [0xe04b],
  ArrowRight: [0xe04d],
};

/**
 * Under XWayland uiohook takes these for each other, such as the left arrow
 * for the right Alt: it fails to detect the keyboard and uses an old table.
 */
const UNCERTAIN_IN_XWAYLAND =
  /^(?:Arrow.+|Home|End|Page.+|Insert|Delete|Pause|ContextMenu|Meta.+|(?:Control|Alt)Right|Numpad(?:Enter|Divide)|F(?:1[3-9]|2\d))$/;

/** Where the hook gets its keys from. */
export type KeySource = NodeJS.Platform | 'xwayland';

export function keySource(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): KeySource {
  return platform === 'linux' && env.XDG_SESSION_TYPE === 'wayland'
    ? 'xwayland'
    : platform;
}

/**
 * The numbers uiohook reports for a `KeyboardEvent.code`. Empty when that is
 * not certain, because a wrong key must never open the microphone.
 */
export function hookKeys(
  code: string,
  layout: KeyboardLayout,
  source: KeySource,
): readonly number[] {
  if (source === 'xwayland' && UNCERTAIN_IN_XWAYLAND.test(code)) {
    return [];
  }
  if (Object.hasOwn(OTHER_KEYS, code)) {
    return OTHER_KEYS[code];
  }
  const letter = /^Key([A-Z])$/.exec(code)?.[1].toLowerCase();
  const punctuation = Object.hasOwn(PUNCTUATION, code)
    ? PUNCTUATION[code]
    : undefined;
  const key = letter ? LETTERS[letter] : punctuation?.key;
  if (key === undefined) {
    return [];
  }
  // Elsewhere uiohook goes by the place of a key, as `code` does.
  if (source !== 'win32' || isUsLayout(layout)) {
    return [key];
  }
  const moved = layout && windowsKey(code, letter, layout);
  return moved ? [moved] : [];
}

function isUsLayout(layout: KeyboardLayout): boolean {
  return (
    layout !== null &&
    Object.keys(LETTERS).every(
      (letter) => layout[`Key${letter.toUpperCase()}`] === letter,
    ) &&
    Object.entries(PUNCTUATION).every(
      ([code, { types }]) => layout[code] === types,
    )
  );
}

/** Windows numbers keys by what they type: Q on AZERTY is where A is on US. */
function windowsKey(
  code: string,
  letter: string | undefined,
  layout: NonNullable<KeyboardLayout>,
): number | undefined {
  const typed = layout[code];
  if (typed !== undefined && Object.hasOwn(FIXED_PUNCTUATION, typed)) {
    return FIXED_PUNCTUATION[typed];
  }
  if (typed !== undefined && Object.hasOwn(LETTERS, typed)) {
    // The Turkish i is not Windows' I: that is the key typing a dotless one.
    const usual = layout[`Key${typed.toUpperCase()}`];
    return letter === typed || (usual !== undefined && isAscii(usual))
      ? LETTERS[typed]
      : undefined;
  }
  // Letters of other alphabets keep the numbers of the US keys below them.
  return letter && !(typed !== undefined && isAscii(typed))
    ? LETTERS[letter]
    : undefined;
}

function isAscii(text: string): boolean {
  return /^[ -~]+$/.test(text);
}
