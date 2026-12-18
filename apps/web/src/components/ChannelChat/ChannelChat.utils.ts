import { ApiError } from '../../api/errors';
import { MAX_PINNED_MESSAGES, type Message } from '../../api/messages';
import { isAfter, type ReadPosition } from '../../api/read-state';

/**
 * The first message from someone else after `since`, if the message before it
 * is loaded too: otherwise the unread run starts further up, out of sight.
 */
export function firstUnreadId(
  messages: Message[],
  since: ReadPosition | null,
  currentUserId: string | undefined,
  hasOlder: boolean,
): string | null {
  if (!since || !currentUserId) {
    return null;
  }
  const index = messages.findIndex(
    (message) =>
      message.author?.id !== currentUserId && isAfter(message, since),
  );
  if (index < 0 || (index === 0 && hasOlder)) {
    return null;
  }
  return messages[index].id;
}

export function sendFailureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'You cannot send messages in this channel.';
    }
    if (error.status === 429) {
      return 'Too many messages. Wait a moment and try again.';
    }
    if (error.status === 413) {
      return error.formMessage ?? 'A file is too large.';
    }
    if (error.status === 415) {
      return error.formMessage ?? 'One of the files is not a supported type.';
    }
    if (error.status === 400 && error.formMessage) {
      return error.formMessage;
    }
  }
  return 'Message could not be sent.';
}

export function pinFailureMessage(error: unknown, pin: boolean): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'You cannot pin messages in this channel.';
    }
    // The client reads 409 bodies as a generic conflict. A deleted message
    // has no menu, so a refused pin means the channel is full.
    if (error.status === 409 && pin) {
      return `This channel already has ${MAX_PINNED_MESSAGES} pinned messages.`;
    }
    if (error.status === 409) {
      return 'This message was removed.';
    }
  }
  return pin
    ? 'Message could not be pinned.'
    : 'Message could not be unpinned.';
}

export function updateFailureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'You cannot edit this message.';
    }
    if (error.status === 409) {
      return 'This message can no longer be edited.';
    }
    if (error.status === 400 && error.formMessage) {
      return error.formMessage;
    }
  }
  return 'Message could not be updated.';
}
