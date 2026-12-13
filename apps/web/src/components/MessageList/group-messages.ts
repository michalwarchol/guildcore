import type { Message } from '../../api/messages';

const RUN_GAP_MS = 30 * 60 * 1000;

export interface GroupedMessage {
  message: Message;
  showAuthor: boolean;
}

export function groupMessages(messages: Message[]): GroupedMessage[] {
  let previous: Message | null = null;
  return messages.map((message) => {
    const showAuthor = previous === null || startsRun(previous, message);
    previous = message;
    return { message, showAuthor };
  });
}

function startsRun(previous: Message, message: Message): boolean {
  // Deleted authors are anonymous, so their messages never share a header.
  if (
    !message.author ||
    !previous.author ||
    message.author.id !== previous.author.id
  ) {
    return true;
  }
  const previousAt = Date.parse(previous.createdAt);
  const messageAt = Date.parse(message.createdAt);
  if (Number.isNaN(previousAt) || Number.isNaN(messageAt)) {
    return true;
  }
  return messageAt - previousAt >= RUN_GAP_MS;
}
