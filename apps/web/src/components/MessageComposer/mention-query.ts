import type { MentionMember } from '../MessageRow/mention-text';

export type MentionCandidate = MentionMember & {
  avatarUrl?: string | null;
};

/** The `@query` the caret is in, as the half-open range [start, end). */
export type MentionQuery = {
  start: number;
  end: number;
  query: string;
};

const HANDLE_CHAR = /[A-Za-z0-9_]/;
const MAX_HANDLE = 32;
export const MENTION_SUGGESTION_LIMIT = 8;

/**
 * Finds the handle being typed right before the caret: an `@` at the start
 * or after a non-word character, then up to 32 handle characters.
 */
export function activeMentionQuery(
  text: string,
  caret: number,
): MentionQuery | null {
  let index = caret;
  while (index > 0 && HANDLE_CHAR.test(text[index - 1])) {
    index -= 1;
  }
  const at = index - 1;
  if (at < 0 || text[at] !== '@' || caret - index > MAX_HANDLE) {
    return null;
  }
  const before = at > 0 ? text[at - 1] : '';
  if (before !== '' && (HANDLE_CHAR.test(before) || before === '@')) {
    return null;
  }
  // Stop where the handle stops, also when the caret sits inside it.
  let end = caret;
  while (end < text.length && HANDLE_CHAR.test(text[end])) {
    end += 1;
  }
  return { start: at, end, query: text.slice(index, caret) };
}

/**
 * Members for a query: usernames starting with it, then display names with
 * a word starting with it, then any other match. Case does not matter.
 */
export function matchMembers(
  members: readonly MentionCandidate[],
  query: string,
  limit = MENTION_SUGGESTION_LIMIT,
): MentionCandidate[] {
  const needle = query.toLowerCase();
  const scored: { member: MentionCandidate; score: number }[] = [];
  for (const member of members) {
    const username = member.username.toLowerCase();
    const display = member.displayName.toLowerCase();
    let score: number;
    if (username.startsWith(needle)) {
      score = 0;
    } else if (display.split(/\s+/).some((word) => word.startsWith(needle))) {
      score = 1;
    } else if (username.includes(needle) || display.includes(needle)) {
      score = 2;
    } else {
      continue;
    }
    scored.push({ member, score });
  }
  return scored
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.member.displayName.localeCompare(b.member.displayName) ||
        a.member.username.localeCompare(b.member.username),
    )
    .slice(0, limit)
    .map((entry) => entry.member);
}

/** Puts `@username ` in place of the query and says where the caret goes. */
export function insertMention(
  text: string,
  query: MentionQuery,
  username: string,
): { text: string; caret: number } {
  const after = text.slice(query.end);
  const spacer = /^\s/.test(after) ? '' : ' ';
  const inserted = `@${username}${spacer}`;
  return {
    text: text.slice(0, query.start) + inserted + after,
    caret: query.start + inserted.length + (spacer ? 0 : 1),
  };
}
