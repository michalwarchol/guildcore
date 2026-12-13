import { useSyncExternalStore } from 'react';

export const timeFormats = ['system', '12h', '24h'] as const;
export const densities = ['comfortable', 'compact'] as const;
export const motionModes = ['system', 'reduce', 'full'] as const;

export type TimeFormat = (typeof timeFormats)[number];
export type Density = (typeof densities)[number];
export type MotionMode = (typeof motionModes)[number];

export type Preferences = {
  timeFormat: TimeFormat;
  density: Density;
  motion: MotionMode;
};

export const PREFERENCES_KEY = 'guildcore.preferences';

export const defaultPreferences: Preferences = {
  timeFormat: 'system',
  density: 'comfortable',
  motion: 'system',
};

const listeners = new Set<() => void>();
let current = read();

function pick<T extends string>(
  allowed: readonly T[],
  value: unknown,
  fallback: T,
): T {
  return allowed.find((option) => option === value) ?? fallback;
}

/** Reads stored preferences, falling back to defaults for anything missing or unknown. */
function read(): Preferences {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(PREFERENCES_KEY) ?? '{}',
    );
    if (parsed && typeof parsed === 'object') {
      stored = parsed as Record<string, unknown>;
    }
  } catch {
    // Unreadable storage keeps the defaults.
  }
  return {
    timeFormat: pick(
      timeFormats,
      stored.timeFormat,
      defaultPreferences.timeFormat,
    ),
    density: pick(densities, stored.density, defaultPreferences.density),
    motion: pick(motionModes, stored.motion, defaultPreferences.motion),
  };
}

function publish(next: Preferences): void {
  current = next;
  applyPreferences();
  for (const listener of listeners) {
    listener();
  }
}

export function getPreferences(): Preferences {
  return current;
}

export function setPreferences(change: Partial<Preferences>): void {
  const next = { ...current, ...change };
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    // Storage can be full or blocked; the change still applies to this tab.
  }
  publish(next);
}

/** Re-reads storage, e.g. after another tab changed it. */
export function reloadPreferences(): void {
  publish(read());
}

export function subscribePreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribePreferences, getPreferences);
}

/** `hour12` for Intl.DateTimeFormat: undefined keeps the locale's clock. */
export function hour12Option(): boolean | undefined {
  switch (current.timeFormat) {
    case '12h':
      return true;
    case '24h':
      return false;
    default:
      return undefined;
  }
}

/** Mirrors density and motion onto <html> data attributes for the stylesheets. */
export function applyPreferences(root = document.documentElement): void {
  root.dataset.density = current.density;
  if (current.motion === 'system') {
    delete root.dataset.motion;
  } else {
    root.dataset.motion = current.motion;
  }
}

export function trackPreferences(): void {
  applyPreferences();
  window.addEventListener('storage', (event) => {
    if (event.key === PREFERENCES_KEY || event.key === null) {
      reloadPreferences();
    }
  });
}
