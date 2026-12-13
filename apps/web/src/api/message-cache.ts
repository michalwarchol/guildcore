import type { InfiniteData } from '@tanstack/react-query';
import type {
  Message,
  MessageAuthor,
  MessagePage,
  MessagePart,
  SendMessageInput,
} from './messages';

export type MessageHistory = InfiniteData<MessagePage, string | undefined>;

export function emptyHistory(): MessageHistory {
  return {
    pages: [{ messages: [], nextCursor: null }],
    pageParams: [undefined],
  };
}

export function optimisticMessage(
  channelId: string,
  input: SendMessageInput,
  author: MessageAuthor,
): Message {
  const parts: MessagePart[] = [
    ...(input.text ? [{ type: 'text' as const, text: input.text }] : []),
    ...input.images.map((file) => ({
      type: 'image' as const,
      url: '',
      contentType: file.type,
      size: file.size,
    })),
    ...input.attachments.map((file) => ({
      type: 'attachment' as const,
      url: '',
      filename: file.name,
      contentType: file.type,
      size: file.size,
    })),
  ];
  return {
    id: `pending:${input.clientMessageId}`,
    channelId,
    author,
    clientMessageId: input.clientMessageId,
    kind: 'user',
    parts,
    createdAt: new Date().toISOString(),
    editedAt: null,
    deletedAt: null,
    pending: true,
  };
}

export function prependMessage(
  current: MessageHistory | undefined,
  message: Message,
): MessageHistory {
  const history = current ?? emptyHistory();
  const [first, ...rest] = history.pages;
  const page = first ?? { messages: [], nextCursor: null };
  return {
    pages: [{ ...page, messages: [message, ...page.messages] }, ...rest],
    pageParams: history.pageParams,
  };
}

export function upsertIncoming(
  current: MessageHistory | undefined,
  incoming: Message,
): MessageHistory {
  const history = current ?? emptyHistory();
  let found = false;
  const pages = history.pages.map((page) => ({
    ...page,
    messages: page.messages.flatMap((message) => {
      if (!sameMessage(message, incoming)) {
        return [message];
      }
      if (found) {
        return [];
      }
      found = true;
      return [incoming];
    }),
  }));
  if (!found) {
    const first = pages[0] ?? { messages: [], nextCursor: null };
    pages[0] = { ...first, messages: [incoming, ...first.messages] };
  }
  return { pages, pageParams: history.pageParams };
}

/**
 * Applies a change to a message that is already loaded. One that is not stays
 * out: adding it would show an old message as the newest.
 */
export function replaceMessage(
  current: MessageHistory | undefined,
  incoming: Message,
): MessageHistory | undefined {
  const loaded = current?.pages.some((page) =>
    page.messages.some((message) => sameMessage(message, incoming)),
  );
  return loaded ? upsertIncoming(current, incoming) : current;
}

export function removePending(
  current: MessageHistory | undefined,
  clientMessageId: string,
): MessageHistory | undefined {
  if (!current) {
    return current;
  }
  return {
    ...current,
    pages: current.pages.map((page) => ({
      ...page,
      messages: page.messages.filter(
        (message) =>
          !(message.pending && message.clientMessageId === clientMessageId),
      ),
    })),
  };
}

export function markDeleted(
  current: MessageHistory | undefined,
  messageId: string,
  deletedAt: string,
): MessageHistory | undefined {
  if (!current) {
    return current;
  }
  return {
    ...current,
    pages: current.pages.map((page) => ({
      ...page,
      messages: page.messages.map((message) =>
        message.id === messageId
          ? { ...message, parts: [], deletedAt }
          : message,
      ),
    })),
  };
}

export function mergeNewestPage(
  current: MessageHistory | undefined,
  fresh: MessagePage,
): MessageHistory {
  if (!current || current.pages.length === 0) {
    return { pages: [fresh], pageParams: [undefined] };
  }

  const loaded = current.pages.flatMap((page) => page.messages);
  if (!overlaps(loaded, fresh.messages)) {
    const freshClientIds = new Set(
      fresh.messages
        .map((message) => message.clientMessageId)
        .filter((id): id is string => id !== null),
    );
    const pending = loaded.filter(
      (message) =>
        message.pending &&
        (message.clientMessageId === null ||
          !freshClientIds.has(message.clientMessageId)),
    );
    return {
      pages: [{ ...fresh, messages: [...pending, ...fresh.messages] }],
      pageParams: [undefined],
    };
  }

  const freshById = new Map(
    fresh.messages.map((message) => [message.id, message]),
  );
  const freshByClient = new Map(
    fresh.messages.flatMap((message) =>
      message.clientMessageId
        ? [[message.clientMessageId, message] as const]
        : [],
    ),
  );
  const pages = current.pages.map((page) => ({
    ...page,
    messages: page.messages.map((message) => {
      const byId = freshById.get(message.id);
      if (byId) {
        return byId;
      }
      if (message.clientMessageId) {
        return freshByClient.get(message.clientMessageId) ?? message;
      }
      return message;
    }),
  }));

  const seen = new Set<string>();
  for (const page of pages) {
    for (const message of page.messages) {
      seen.add(message.id);
      if (message.clientMessageId) {
        seen.add(`client:${message.clientMessageId}`);
      }
    }
  }
  const newcomers = fresh.messages.filter((message) => {
    if (seen.has(message.id)) {
      return false;
    }
    return !(
      message.clientMessageId && seen.has(`client:${message.clientMessageId}`)
    );
  });
  const first = pages[0] ?? { messages: [], nextCursor: null };
  pages[0] = { ...first, messages: [...newcomers, ...first.messages] };
  return { pages, pageParams: current.pageParams };
}

function overlaps(loaded: Message[], fresh: Message[]): boolean {
  if (loaded.length === 0 || fresh.length === 0) {
    return loaded.length === 0 && fresh.length > 0;
  }
  const ids = new Set(loaded.map((message) => message.id));
  const clientIds = new Set(
    loaded
      .map((message) => message.clientMessageId)
      .filter((id): id is string => id !== null),
  );
  return fresh.some(
    (message) =>
      ids.has(message.id) ||
      (message.clientMessageId !== null &&
        clientIds.has(message.clientMessageId)),
  );
}

function sameMessage(existing: Message, incoming: Message): boolean {
  if (existing.id === incoming.id) {
    return true;
  }
  return (
    existing.clientMessageId !== null &&
    incoming.clientMessageId !== null &&
    existing.clientMessageId === incoming.clientMessageId
  );
}
