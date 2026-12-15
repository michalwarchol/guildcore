/** Most members one message can mention; further tokens are ignored. */
export const MAX_MENTIONS_PER_MESSAGE = 20;

const MENTION_TOKEN =
  /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/gi;

/**
 * The user ids a text mentions, as `<@uuid>` tokens, lower-cased, in order of
 * first appearance and without repeats. At most MAX_MENTIONS_PER_MESSAGE.
 */
export function parseMentionIds(text: string): string[] {
  const ids: string[] = [];
  for (const match of text.matchAll(MENTION_TOKEN)) {
    const id = match[1].toLowerCase();
    if (!ids.includes(id)) {
      ids.push(id);
      if (ids.length === MAX_MENTIONS_PER_MESSAGE) {
        break;
      }
    }
  }
  return ids;
}

/** The text of a message's stored parts, joined; empty for anything else. */
export function textOfParts(parts: unknown): string {
  if (!Array.isArray(parts)) {
    return '';
  }
  return parts
    .flatMap((part: unknown) =>
      typeof part === 'object' &&
      part !== null &&
      'type' in part &&
      part.type === 'text' &&
      'text' in part &&
      typeof part.text === 'string'
        ? [part.text]
        : [],
    )
    .join('\n');
}
