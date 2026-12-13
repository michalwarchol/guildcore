import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { currentUserQueryKey, request, type UserProfile } from './auth';
import {
  optimisticMessage,
  markDeleted,
  prependMessage,
  removePending,
  upsertIncoming,
  type MessageHistory,
} from './message-cache';

export const MESSAGE_TEXT_LIMIT = 2000;

const MIB = 1024 * 1024;

export const MESSAGE_IMAGE_LIMIT = 10;
export const MESSAGE_ATTACHMENT_LIMIT = 5;
export const MESSAGE_FILE_LIMIT = 10;
export const MESSAGE_IMAGE_MAX_BYTES = 8 * MIB;
export const MESSAGE_ATTACHMENT_MAX_BYTES = 25 * MIB;

export const IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export const IMAGE_ACCEPT = IMAGE_TYPES.join(',');

export const ATTACHMENT_EXTENSIONS = [
  '.pdf',
  '.zip',
  '.docx',
  '.xlsx',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
  '.txt',
  '.csv',
  '.json',
  '.md',
  '.log',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
] as const;

export const ATTACHMENT_ACCEPT = ATTACHMENT_EXTENSIONS.join(',');

export interface MessageAuthor {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export const DELETED_USER_NAME = 'Deleted user';

/** The name to show for an author, who is null after deleting their account. */
export function authorName(author: MessageAuthor | null): string {
  return author?.displayName ?? DELETED_USER_NAME;
}

export interface TextPart {
  type: 'text';
  text: string;
}

export interface ImagePart {
  type: 'image';
  url: string;
  contentType: string;
  size: number;
}

export interface AttachmentPart {
  type: 'attachment';
  url: string;
  filename: string;
  contentType: string;
  size: number;
}

/** Snapshot of an event's details; live data comes from api/events. */
export interface EventPart {
  type: 'event';
  eventId: string;
  name: string;
  description: string;
  startsAt: string;
  durationMinutes: number;
  maxSlots: number;
}

export type MessagePart = TextPart | ImagePart | AttachmentPart | EventPart;

export interface Message {
  id: string;
  channelId: string;
  /** Null once the author has deleted their account. */
  author: MessageAuthor | null;
  clientMessageId: string | null;
  kind: 'user';
  parts: MessagePart[];
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  pending?: boolean;
}

export interface MessagePage {
  messages: Message[];
  nextCursor: string | null;
}

export interface MessageFiles {
  images: File[];
  attachments: File[];
}

export interface SendMessageInput extends MessageFiles {
  text: string;
  clientMessageId: string;
}

export function sendMessageBody(input: SendMessageInput): string | FormData {
  const parts: TextPart[] = input.text
    ? [{ type: 'text', text: input.text }]
    : [];
  if (input.images.length === 0 && input.attachments.length === 0) {
    return JSON.stringify({ clientMessageId: input.clientMessageId, parts });
  }
  const body = new FormData();
  body.set('clientMessageId', input.clientMessageId);
  if (parts.length > 0) {
    body.set('parts', JSON.stringify(parts));
  }
  for (const image of input.images) {
    body.append('images', image);
  }
  for (const attachment of input.attachments) {
    body.append('attachments', attachment);
  }
  return body;
}

export function messagesQueryKey(channelId: string): readonly string[] {
  return ['channels', channelId, 'messages'];
}

export function listMessages(
  channelId: string,
  cursor?: string,
): Promise<MessagePage> {
  const params = new URLSearchParams();
  if (cursor) {
    params.set('cursor', cursor);
  }
  const query = params.toString();
  return request<MessagePage>(
    `/api/v1/channels/${channelId}/messages${query ? `?${query}` : ''}`,
  );
}

export function chronologicalMessages(pages: MessagePage[]): Message[] {
  return pages
    .slice()
    .reverse()
    .flatMap((page) => page.messages.slice().reverse());
}

export function useMessages(channelId: string) {
  return useInfiniteQuery({
    queryKey: messagesQueryKey(channelId),
    queryFn: ({ pageParam }) => listMessages(channelId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: channelId !== '',
    // The socket keeps history current and refetches the newest page after a
    // reconnect, so a full refetch (on focus, remount or reconnect) would only
    // reload every page with new signed image URLs.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useSendMessage(channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SendMessageInput) =>
      request<Message>(`/api/v1/channels/${channelId}/messages`, {
        method: 'POST',
        body: sendMessageBody(input),
      }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: messagesQueryKey(channelId),
      });
      const profile =
        queryClient.getQueryData<UserProfile>(currentUserQueryKey);
      const pending = optimisticMessage(
        channelId,
        input,
        authorFromProfile(profile),
      );
      queryClient.setQueryData<MessageHistory>(
        messagesQueryKey(channelId),
        (current) => prependMessage(current, pending),
      );
    },
    onSuccess: (message) => {
      queryClient.setQueryData<MessageHistory>(
        messagesQueryKey(channelId),
        (current) => upsertIncoming(current, message),
      );
    },
    onError: (_error, input) => {
      queryClient.setQueryData<MessageHistory>(
        messagesQueryKey(channelId),
        (current) => removePending(current, input.clientMessageId),
      );
    },
  });
}

export function useUpdateMessage(channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { messageId: string; text: string }) =>
      request<Message>(`/api/v1/messages/${input.messageId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          parts: [{ type: 'text', text: input.text }],
        }),
      }),
    onSuccess: (message) => {
      queryClient.setQueryData<MessageHistory>(
        messagesQueryKey(channelId),
        (current) => upsertIncoming(current, message),
      );
    },
  });
}

export function useRemoveMessage(channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) =>
      request<void>(`/api/v1/messages/${messageId}`, { method: 'DELETE' }),
    onSuccess: (_result, messageId) => {
      queryClient.setQueryData<MessageHistory>(
        messagesQueryKey(channelId),
        (current) => markDeleted(current, messageId, new Date().toISOString()),
      );
    },
  });
}

function authorFromProfile(profile: UserProfile | undefined): MessageAuthor {
  if (!profile) {
    return {
      id: 'unknown',
      username: 'you',
      displayName: 'You',
      avatarUrl: null,
    };
  }
  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
  };
}
