/**
 * Reports whether a key is held, wherever the focus is. The key keeps its
 * normal effect, so it still types in a text field. Returns a function that
 * stops listening.
 */
export function listenForKey(
  code: string,
  onHeld: (held: boolean) => void,
): () => void {
  function onKeyDown(event: KeyboardEvent): void {
    // macOS reports no key up while Cmd is held, so Cmd+key never starts.
    const withCommand = event.metaKey && !code.startsWith('Meta');
    if (event.code === code && !event.repeat && !withCommand) {
      onHeld(true);
    }
  }

  function onKeyUp(event: KeyboardEvent): void {
    // Cmd pressed after the key hides that key's release.
    if (event.code === code || event.key === 'Meta') {
      onHeld(false);
    }
  }

  // A key released outside the page is never reported.
  function release(): void {
    onHeld(false);
  }

  // Capturing, so no component can swallow the key.
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);
  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', release);
  };
}
