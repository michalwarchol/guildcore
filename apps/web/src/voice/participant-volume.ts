import { useSyncExternalStore } from 'react';

/** Percent by user id; people at full volume are left out. */
export type ParticipantVolumes = ReadonlyMap<string, number>;

/** Only this browser plays them quieter, so it is not part of the account. */
export const VOLUMES_KEY = 'guildcore.voice-volumes';

export const FULL_VOLUME = 100;

const listeners = new Set<() => void>();
let current = read();

function read(): ParticipantVolumes {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(VOLUMES_KEY) ?? '{}',
    );
    if (stored && typeof stored === 'object') {
      return new Map(
        Object.entries(stored).filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === 'number' &&
            entry[1] >= 0 &&
            entry[1] < FULL_VOLUME,
        ),
      );
    }
  } catch {
    // Unreadable storage keeps everyone at full volume.
  }
  return new Map();
}

function publish(next: ParticipantVolumes): void {
  current = next;
  for (const listener of listeners) {
    listener();
  }
}

export function getParticipantVolumes(): ParticipantVolumes {
  return current;
}

export function getParticipantVolume(userId: string): number {
  return current.get(userId) ?? FULL_VOLUME;
}

export function setParticipantVolume(userId: string, percent: number): void {
  const volume = Math.min(FULL_VOLUME, Math.max(0, percent));
  const next = new Map(current);
  if (volume === FULL_VOLUME) {
    next.delete(userId);
  } else {
    next.set(userId, volume);
  }
  try {
    localStorage.setItem(VOLUMES_KEY, JSON.stringify(Object.fromEntries(next)));
  } catch {
    // Storage can be full or blocked; the change still applies to this tab.
  }
  publish(next);
}

export function subscribeParticipantVolumes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useParticipantVolumes(): ParticipantVolumes {
  return useSyncExternalStore(
    subscribeParticipantVolumes,
    getParticipantVolumes,
  );
}

/** Follows a change made in another tab. */
export function trackParticipantVolumes(): void {
  window.addEventListener('storage', (event) => {
    if (event.key === VOLUMES_KEY || event.key === null) {
      publish(read());
    }
  });
}
