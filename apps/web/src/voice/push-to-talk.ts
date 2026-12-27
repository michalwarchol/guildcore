import { desktopBridge } from '../desktop';

/**
 * Reports whether a key is held, wherever in the page the focus is; in the
 * desktop app also while another app has it. The key keeps its normal effect,
 * so it still types in a text field. Returns a function that stops listening.
 */
export function listenForKey(
  code: string,
  onHeld: (held: boolean) => void,
): () => void {
  // The page is heard as well as the system, which may not report the key.
  let heldInPage = false;
  let heldInSystem = false;

  function setHeldInPage(held: boolean): void {
    heldInPage = held;
    onHeld(heldInPage || heldInSystem);
  }

  function onKeyDown(event: KeyboardEvent): void {
    // macOS reports no key up while Cmd is held, so Cmd+key never starts.
    const withCommand = event.metaKey && !code.startsWith('Meta');
    if (event.code === code && !event.repeat && !withCommand) {
      setHeldInPage(true);
    }
  }

  function onKeyUp(event: KeyboardEvent): void {
    // Cmd pressed after the key hides that key's release.
    if (event.code === code || event.key === 'Meta') {
      setHeldInPage(false);
    }
  }

  // A key released outside the page is never reported to it.
  function release(): void {
    setHeldInPage(false);
  }

  // Capturing, so no component can swallow the key.
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', release);
  const stopSystem = desktopBridge()?.watchKey(code, (held) => {
    heldInSystem = held;
    onHeld(heldInPage || heldInSystem);
  });
  return () => {
    stopSystem?.();
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', release);
    document.removeEventListener('visibilitychange', release);
  };
}
