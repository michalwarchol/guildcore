import type { MessageAuthor } from '../api/messages';

/** Server → room event, mirrored from the API's `TypingEvent`. */
export const TYPING_EVENT = 'channel.typing';
export const TYPING_START = 'channel.typing.start';
export const TYPING_STOP = 'channel.typing.stop';

/** How often a typing client re-announces itself. */
export const TYPING_HEARTBEAT_MS = 3_000;
/** How long after the last keystroke a client announces it stopped. */
export const TYPING_IDLE_MS = 5_000;
/** How long a receiver keeps a typing row without a fresh heartbeat. */
export const TYPING_TTL_MS = 6_000;

export type TypingUser = Pick<
  MessageAuthor,
  'id' | 'displayName' | 'avatarUrl'
>;

export type TypingEvent =
  | { channelId: string; typing: true; user: MessageAuthor }
  | { channelId: string; typing: false; userId: string };

export type TypingEntry = {
  user: TypingUser;
  startedAt: number;
  expiresAt: number;
};

/** Adds or refreshes a typer; rows keep the order people started typing in. */
export function markTyping(
  entries: TypingEntry[],
  user: TypingUser,
  now: number,
  ttl: number = TYPING_TTL_MS,
): TypingEntry[] {
  const expiresAt = now + ttl;
  const index = entries.findIndex((entry) => entry.user.id === user.id);
  if (index === -1) {
    return [...entries, { user, startedAt: now, expiresAt }];
  }
  return entries.map((entry, at) =>
    at === index ? { ...entry, user, expiresAt } : entry,
  );
}

export function removeTyper(
  entries: TypingEntry[],
  userId: string,
): TypingEntry[] {
  return entries.some((entry) => entry.user.id === userId)
    ? entries.filter((entry) => entry.user.id !== userId)
    : entries;
}

export function pruneExpired(
  entries: TypingEntry[],
  now: number,
): TypingEntry[] {
  return entries.some((entry) => entry.expiresAt <= now)
    ? entries.filter((entry) => entry.expiresAt > now)
    : entries;
}

export function nextExpiry(entries: TypingEntry[]): number | null {
  return entries.length === 0
    ? null
    : Math.min(...entries.map((entry) => entry.expiresAt));
}
