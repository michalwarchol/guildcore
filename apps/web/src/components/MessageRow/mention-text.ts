import type { Message } from '../../api/messages';

/** Who a mention names; a subset of a guild member. */
export type MentionMember = {
  id: string;
  username: string;
  displayName: string;
};

export type MentionMembers = ReadonlyMap<string, MentionMember>;

export type MentionSegment =
  { type: 'text'; text: string } | { type: 'mention'; userId: string };

export const UNKNOWN_MEMBER_LABEL = '@unknown-member';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** How a mention travels and is stored: `<@userId>`. */
function tokenPattern(): RegExp {
  return new RegExp(`<@(${UUID})>`, 'gi');
}

/**
 * `@username` as typed in the composer. Usernames are 3 to 32 of a-z, 0-9
 * and _; the handle must not follow a word character, so `a@b` stays text.
 */
function handlePattern(): RegExp {
  return /(^|[^\w@])@([a-z0-9_]{3,32})(?![\w])/gi;
}

export function mentionToken(userId: string): string {
  return `<@${userId}>`;
}

/** Text and mentions in order, for rendering. */
export function splitMentions(text: string): MentionSegment[] {
  const segments: MentionSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(tokenPattern())) {
    const start = match.index;
    if (start > last) {
      segments.push({ type: 'text', text: text.slice(last, start) });
    }
    segments.push({ type: 'mention', userId: match[1].toLowerCase() });
    last = start + match[0].length;
  }
  if (last < text.length) {
    segments.push({ type: 'text', text: text.slice(last) });
  }
  return segments;
}

/** `@Display Name`, or a placeholder for someone no longer in the guild. */
export function mentionLabel(userId: string, members?: MentionMembers): string {
  const member = members?.get(userId.toLowerCase());
  return member ? `@${member.displayName}` : UNKNOWN_MEMBER_LABEL;
}

/** Text as people read it: for copying, excerpts and previews. */
export function mentionsToPlain(
  text: string,
  members?: MentionMembers,
): string {
  return text.replace(tokenPattern(), (_token, id: string) =>
    mentionLabel(id, members),
  );
}

/**
 * Turns `@username` handles of guild members into mention tokens before a
 * message is sent. Handles that match nobody stay as typed.
 */
export function encodeMentions(draft: string, members: MentionMembers): string {
  const byUsername = new Map<string, MentionMember>();
  for (const member of members.values()) {
    byUsername.set(member.username.toLowerCase(), member);
  }
  return draft.replace(
    handlePattern(),
    (handle, before: string, username: string) => {
      const member = byUsername.get(username.toLowerCase());
      return member ? `${before}${mentionToken(member.id)}` : handle;
    },
  );
}

/**
 * Turns mention tokens back into `@username` handles for editing. A token for
 * someone who left the guild stays a token, so saving keeps the mention.
 */
export function decodeMentions(text: string, members: MentionMembers): string {
  return text.replace(tokenPattern(), (token, id: string) => {
    const member = members.get(id.toLowerCase());
    return member ? `@${member.username}` : token;
  });
}

export function textMentions(text: string, userId: string): boolean {
  return text.toLowerCase().includes(mentionToken(userId.toLowerCase()));
}

export function messageMentions(message: Message, userId: string): boolean {
  if (message.deletedAt !== null) {
    return false;
  }
  return message.parts.some(
    (part) => part.type === 'text' && textMentions(part.text, userId),
  );
}

export function mentionMembers(
  members: readonly MentionMember[] | undefined,
): MentionMembers {
  return new Map(
    (members ?? []).map((member) => [member.id.toLowerCase(), member]),
  );
}
