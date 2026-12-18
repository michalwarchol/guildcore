import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/errors';
import { MAX_PINNED_MESSAGES, type Message } from '../../api/messages';
import {
  firstUnreadId,
  pinFailureMessage,
  sendFailureMessage,
  updateFailureMessage,
} from './ChannelChat.utils';

function message(id: string, createdAt: string, authorId: string): Message {
  return {
    id,
    channelId: 'channel-1',
    author: {
      id: authorId,
      username: authorId,
      displayName: authorId,
      avatarUrl: null,
    },
    clientMessageId: null,
    kind: 'user',
    parts: [{ type: 'text', text: id }],
    createdAt,
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

const messages = [
  message('m1', '2026-12-03T15:00:00.000Z', 'mina'),
  message('m2', '2026-12-03T15:01:00.000Z', 'rowan'),
  message('m3', '2026-12-03T15:02:00.000Z', 'mina'),
];

describe('firstUnreadId', () => {
  it('skips the reader’s own messages', () => {
    const since = { createdAt: '2026-12-03T15:00:00.000Z', id: 'm1' };
    expect(firstUnreadId(messages, since, 'rowan', false)).toBe('m3');
  });

  it('hides the divider when the unread run starts above the loaded page', () => {
    const since = { createdAt: '2026-12-03T14:00:00.000Z', id: null };
    expect(firstUnreadId(messages, since, 'rowan', true)).toBeNull();
    // With nothing older to load, the first message starts the run.
    expect(firstUnreadId(messages, since, 'rowan', false)).toBe('m1');
  });

  it('has no divider without a snapshot or a reader', () => {
    expect(firstUnreadId(messages, null, 'rowan', false)).toBeNull();
    expect(
      firstUnreadId(
        messages,
        { createdAt: '2026-12-03T14:00:00.000Z', id: null },
        undefined,
        false,
      ),
    ).toBeNull();
  });
});

function apiError(status: number, formMessage: string | null = null): ApiError {
  return new ApiError(status, {}, formMessage);
}

describe('sendFailureMessage', () => {
  it('explains known refusals', () => {
    expect(sendFailureMessage(apiError(403))).toBe(
      'You cannot send messages in this channel.',
    );
    expect(sendFailureMessage(apiError(429))).toBe(
      'Too many messages. Wait a moment and try again.',
    );
    expect(sendFailureMessage(apiError(413))).toBe('A file is too large.');
    expect(sendFailureMessage(apiError(415, 'No .exe files'))).toBe(
      'No .exe files',
    );
    expect(sendFailureMessage(apiError(400, 'Too long'))).toBe('Too long');
  });

  it('falls back for anything else', () => {
    expect(sendFailureMessage(apiError(400))).toBe(
      'Message could not be sent.',
    );
    expect(sendFailureMessage(new Error('offline'))).toBe(
      'Message could not be sent.',
    );
  });
});

describe('pinFailureMessage', () => {
  it('reads a refused pin as a full channel', () => {
    expect(pinFailureMessage(apiError(409), true)).toBe(
      `This channel already has ${MAX_PINNED_MESSAGES} pinned messages.`,
    );
    expect(pinFailureMessage(apiError(409), false)).toBe(
      'This message was removed.',
    );
  });

  it('falls back by direction', () => {
    expect(pinFailureMessage(apiError(403), true)).toBe(
      'You cannot pin messages in this channel.',
    );
    expect(pinFailureMessage(new Error('offline'), true)).toBe(
      'Message could not be pinned.',
    );
    expect(pinFailureMessage(new Error('offline'), false)).toBe(
      'Message could not be unpinned.',
    );
  });
});

describe('updateFailureMessage', () => {
  it('explains known refusals and falls back', () => {
    expect(updateFailureMessage(apiError(403))).toBe(
      'You cannot edit this message.',
    );
    expect(updateFailureMessage(apiError(409))).toBe(
      'This message can no longer be edited.',
    );
    expect(updateFailureMessage(apiError(400, 'Too long'))).toBe('Too long');
    expect(updateFailureMessage(new Error('offline'))).toBe(
      'Message could not be updated.',
    );
  });
});
