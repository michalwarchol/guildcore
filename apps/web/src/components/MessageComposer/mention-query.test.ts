import { describe, expect, it } from 'vitest';
import {
  activeMentionQuery,
  insertMention,
  matchMembers,
  type MentionCandidate,
} from './mention-query';

const members: MentionCandidate[] = [
  { id: '1', username: 'ada', displayName: 'Ada Lovelace' },
  { id: '2', username: 'grace_h', displayName: 'Grace Hopper' },
  { id: '3', username: 'lin', displayName: 'Adam Lin' },
  { id: '4', username: 'zed', displayName: 'Zed' },
];

describe('activeMentionQuery', () => {
  it('finds a handle being typed at the caret', () => {
    expect(activeMentionQuery('hi @ad', 6)).toEqual({
      start: 3,
      end: 6,
      query: 'ad',
    });
  });

  it('opens on a bare @', () => {
    expect(activeMentionQuery('@', 1)).toEqual({ start: 0, end: 1, query: '' });
  });

  it('spans the whole handle when the caret is inside it', () => {
    expect(activeMentionQuery('@grace later', 3)).toEqual({
      start: 0,
      end: 6,
      query: 'gr',
    });
  });

  it('ignores emails, double @ and finished handles', () => {
    expect(activeMentionQuery('mail ada@ex', 11)).toBeNull();
    expect(activeMentionQuery('@@ada', 5)).toBeNull();
    expect(activeMentionQuery('@ada ', 5)).toBeNull();
    expect(activeMentionQuery('no handle', 9)).toBeNull();
  });
});

describe('matchMembers', () => {
  it('ranks username prefixes, then name words, then anything else', () => {
    expect(matchMembers(members, 'ad').map((member) => member.id)).toEqual([
      '1',
      '3',
    ]);
    expect(matchMembers(members, 'hop').map((member) => member.id)).toEqual([
      '2',
    ]);
    // Both only contain it, so they sort by display name.
    expect(matchMembers(members, 'ACE').map((member) => member.id)).toEqual([
      '1',
      '2',
    ]);
  });

  it('lists everyone, up to the limit, for an empty query', () => {
    expect(matchMembers(members, '', 3)).toHaveLength(3);
  });
});

describe('insertMention', () => {
  it('replaces the query with the handle and a space', () => {
    const text = 'hi @gr';
    const query = activeMentionQuery(text, text.length);
    expect(query).not.toBeNull();
    expect(insertMention(text, query!, 'grace_h')).toEqual({
      text: 'hi @grace_h ',
      caret: 12,
    });
  });

  it('reuses following whitespace', () => {
    const text = '@gr there';
    expect(
      insertMention(text, { start: 0, end: 3, query: 'gr' }, 'grace_h'),
    ).toEqual({ text: '@grace_h there', caret: 9 });
  });
});
