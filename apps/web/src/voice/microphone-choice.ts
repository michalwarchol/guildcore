import { useSyncExternalStore } from 'react';

export type Microphone = {
  deviceId: string;
  /** Browsers hide names until access is allowed, so it is kept with the id. */
  label: string;
};

/** Null follows the browser's default microphone. */
export type MicrophoneChoice = Microphone | null;

/** Device ids differ per browser, so the choice is not part of the account. */
export const MICROPHONE_KEY = 'guildcore.microphone';

const listeners = new Set<() => void>();
let current = read();

function read(): MicrophoneChoice {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(MICROPHONE_KEY) ?? 'null',
    );
    if (
      stored &&
      typeof stored === 'object' &&
      'deviceId' in stored &&
      'label' in stored &&
      typeof stored.deviceId === 'string' &&
      typeof stored.label === 'string' &&
      stored.deviceId
    ) {
      return { deviceId: stored.deviceId, label: stored.label };
    }
  } catch {
    // Unreadable storage keeps the default.
  }
  return null;
}

function publish(next: MicrophoneChoice): void {
  if (next?.deviceId === current?.deviceId) {
    return;
  }
  current = next;
  for (const listener of listeners) {
    listener();
  }
}

export function getMicrophoneChoice(): MicrophoneChoice {
  return current;
}

export function chooseMicrophone(choice: MicrophoneChoice): void {
  try {
    if (choice) {
      localStorage.setItem(MICROPHONE_KEY, JSON.stringify(choice));
    } else {
      localStorage.removeItem(MICROPHONE_KEY);
    }
  } catch {
    // Storage can be full or blocked; the choice still applies to this tab.
  }
  publish(choice);
}

export function subscribeMicrophoneChoice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMicrophoneChoice(): MicrophoneChoice {
  return useSyncExternalStore(subscribeMicrophoneChoice, getMicrophoneChoice);
}

/** Follows a choice made in another tab. */
export function trackMicrophoneChoice(): void {
  window.addEventListener('storage', (event) => {
    if (event.key === MICROPHONE_KEY || event.key === null) {
      publish(read());
    }
  });
}

const capture = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

type MicrophoneConstraints = typeof capture & {
  deviceId: ConstrainDOMStringParameters;
};

/**
 * Opens the chosen microphone, or the default one when it is not connected.
 * Used by calls and by the test, so both sound the same. The device is asked
 * for exactly: Chrome opens the default one when it is merely `ideal`.
 */
export async function openChosenMicrophone<T>(
  open: (constraints: MicrophoneConstraints) => Promise<T>,
): Promise<T> {
  if (current) {
    try {
      return await open({ ...capture, deviceId: { exact: current.deviceId } });
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name !== 'OverconstrainedError' && name !== 'NotFoundError') {
        throw error;
      }
    }
  }
  return open({ ...capture, deviceId: { ideal: 'default' } });
}
