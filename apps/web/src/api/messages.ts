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

export interface MessageAuthor {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface TextPart {
  type: 'text';
  text: string;
}

export interface Message {
  id: string;
  channelId: string;
  author: MessageAuthor;
  clientMessageId: string | null;
  kind: 'user';
  parts: TextPart[];
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  pending?: boolean;
}

export interface MessagePage {
  messages: Message[];
  nextCursor: string | null;
}

export interface SendMessageInput {
  text: string;
  clientMessageId: string;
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
  });
}

export function useSendMessage(channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SendMessageInput) =>
      request<Message>(`/api/v1/channels/${channelId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          clientMessageId: input.clientMessageId,
          parts: [{ type: 'text', text: input.text }],
        }),
      }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({
        queryKey: messagesQueryKey(channelId),
      });
      const profile =
        queryClient.getQueryData<UserProfile>(currentUserQueryKey);
      const pending = optimisticMessage(
        channelId,
        input.text,
        input.clientMessageId,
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
