import { TYPING_HEARTBEAT_MS, TYPING_IDLE_MS } from './typing';

export type TypingThrottleOptions = {
  onStart: () => void;
  onStop: () => void;
  heartbeatMs?: number;
  idleMs?: number;
};

export type TypingThrottle = {
  /** Call on every draft change. */
  update: (draft: string) => void;
  /** Announces a stop if typing was announced; safe to call repeatedly. */
  stop: () => void;
};

/**
 * Turns draft changes into start/stop announcements:
 * - start on the first non-empty draft, then a heartbeat every `heartbeatMs`
 *   while typing continues, so receivers never time the row out mid-word;
 * - stop once the draft is empty, or `idleMs` after the last keystroke.
 */
export function createTypingThrottle({
  onStart,
  onStop,
  heartbeatMs = TYPING_HEARTBEAT_MS,
  idleMs = TYPING_IDLE_MS,
}: TypingThrottleOptions): TypingThrottle {
  let typing = false;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let idle: ReturnType<typeof setTimeout> | null = null;

  function clearTimers(): void {
    if (heartbeat !== null) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
    if (idle !== null) {
      clearTimeout(idle);
      idle = null;
    }
  }

  function stop(): void {
    clearTimers();
    if (!typing) {
      return;
    }
    typing = false;
    onStop();
  }

  function update(draft: string): void {
    if (draft.trim() === '') {
      stop();
      return;
    }
    if (!typing) {
      typing = true;
      onStart();
      heartbeat = setInterval(onStart, heartbeatMs);
    }
    if (idle !== null) {
      clearTimeout(idle);
    }
    idle = setTimeout(stop, idleMs);
  }

  return { update, stop };
}
