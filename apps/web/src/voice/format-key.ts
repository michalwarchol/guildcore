const NAMES: Record<string, string> = {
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

/** Names a `KeyboardEvent.code` for people: `KeyV` is V. */
export function formatKey(code: string): string {
  const character = /^(?:Key([A-Z])|Digit(\d))$/.exec(code);
  if (character) {
    return character[1] ?? character[2];
  }
  const sided = /^(Control|Shift|Alt|Meta)(Left|Right)$/.exec(code);
  if (sided) {
    return `${sided[2]} ${sided[1] === 'Control' ? 'Ctrl' : sided[1]}`;
  }
  // The rest reads well once split: ArrowUp, CapsLock, Numpad0.
  return NAMES[code] ?? code.replace(/([a-z])([A-Z\d])/g, '$1 $2');
}
