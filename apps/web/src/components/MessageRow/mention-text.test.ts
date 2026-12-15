import { describe, expect, it } from 'vitest';
import type { Message } from '../../api/messages';
import {
  decodeMentions,
  encodeMentions,
  mentionLabel,
  mentionMembers,
  mentionsToPlain,
  messageMentions,
  splitMentions,
  UNKNOWN_MEMBER_LABEL,
} from './mention-text';

const ADA = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const GONE = '99999999-9999-4999-8999-999999999999';

const members = mentionMembers([
  { id: ADA, username: 'ada', displayName: 'Ada Lovelace' },
  { id: BOB, username: 'bob_99', displayName: 'Bob' },
]);

describe('splitMentions', () => {
  it('splits text around mention tokens', () => {
    expect(splitMentions(`hi <@${ADA}>, and <@${BOB}>`)).toEqual([
      { type: 'text', text: 'hi ' },
      { type: 'mention', userId: ADA },
      { type: 'text', text: ', and ' },
      { type: 'mention', userId: BOB },
    ]);
  });

  it('leaves text without tokens whole', () => {
    expect(splitMentions('<@nope> @ada')).toEqual([
      { type: 'text', text: '<@nope> @ada' },
    ]);
  });

  it('lower-cases ids', () => {
    expect(splitMentions(`<@${ADA.toUpperCase()}>`)).toEqual([
      { type: 'mention', userId: ADA },
    ]);
  });
});

describe('labels', () => {
  it('names members by display name and others as unknown', () => {
    expect(mentionLabel(ADA, members)).toBe('@Ada Lovelace');
    expect(mentionLabel(GONE, members)).toBe(UNKNOWN_MEMBER_LABEL);
    expect(mentionsToPlain(`gg <@${BOB}> <@${GONE}>`, members)).toBe(
      `gg @Bob ${UNKNOWN_MEMBER_LABEL}`,
    );
  });
});

describe('encodeMentions', () => {
  it('turns member handles into tokens, in any case', () => {
    expect(encodeMentions('@ada and @BOB_99 go', members)).toBe(
      `<@${ADA}> and <@${BOB}> go`,
    );
  });

  it('leaves unknown handles, emails and partial handles alone', () => {
    expect(
      encodeMentions('@nobody mail ada@ada.com @adam (@ada)', members),
    ).toBe(`@nobody mail ada@ada.com @adam (<@${ADA}>)`);
  });

  it('handles adjacent mentions and line starts', () => {
    expect(encodeMentions('@ada\n@bob_99 @ada,@bob_99', members)).toBe(
      `<@${ADA}>\n<@${BOB}> <@${ADA}>,<@${BOB}>`,
    );
  });
});

describe('decodeMentions', () => {
  it('round-trips with encodeMentions', () => {
    const draft = 'hey @ada, ping @bob_99!';
    expect(decodeMentions(encodeMentions(draft, members), members)).toBe(draft);
  });

  it('keeps tokens of people who are not members', () => {
    expect(decodeMentions(`<@${GONE}> hi`, members)).toBe(`<@${GONE}> hi`);
  });
});

describe('messageMentions', () => {
  function message(text: string, deleted = false): Message {
    return {
      id: 'm-1',
      channelId: 'c-1',
      author: null,
      clientMessageId: null,
      kind: 'user',
      parts: deleted ? [] : [{ type: 'text', text }],
      createdAt: '2026-01-01T00:00:00.000Z',
      editedAt: null,
      deletedAt: deleted ? '2026-01-01T00:00:01.000Z' : null,
      pinnedAt: null,
      pinnedBy: null,
    };
  }

  it('tells whether a message mentions a user', () => {
    expect(messageMentions(message(`yo <@${ADA}>`), ADA)).toBe(true);
    expect(messageMentions(message(`yo <@${ADA}>`), BOB)).toBe(false);
    expect(messageMentions(message('', true), ADA)).toBe(false);
  });
});
