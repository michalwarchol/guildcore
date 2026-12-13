import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { currentUserQueryKey, request, type UserProfile } from './auth';
import {
  applyEvent,
  eventQueryKey,
  forgetEvent,
  guildEventsQueryKey,
} from './event-cache';
import {
  markDeleted,
  replaceMessage,
  upsertIncoming,
  type MessageHistory,
} from './message-cache';
import { messagesQueryKey, type Message, type MessageAuthor } from './messages';

export interface GuildEvent {
  id: string;
  guildId: string;
  channelId: string;
  messageId: string | null;
  /** Null once the creator has deleted their account. */
  creator: MessageAuthor | null;
  name: string;
  description: string;
  startsAt: string;
  durationMinutes: number;
  endsAt: string;
  maxSlots: number;
  participants: MessageAuthor[];
  createdAt: string;
}

export interface CreateEventInput {
  clientMessageId: string;
  name: string;
  description: string;
  startsAt: string;
  durationMinutes: number;
  maxSlots: number;
}

/** What a member can change; also what the update form starts from. */
export type EventDetails = Pick<
  GuildEvent,
  | 'id'
  | 'channelId'
  | 'name'
  | 'description'
  | 'startsAt'
  | 'durationMinutes'
  | 'maxSlots'
>;

export type EventChanges = Partial<Omit<EventDetails, 'id' | 'channelId'>>;

export interface CreatedEvent {
  event: GuildEvent;
  message: Message;
}

export interface UpdatedEvent {
  event: GuildEvent;
  /** Null when nothing changed. */
  message: Message | null;
}

/** The fields a client needs to remove an event and its message. */
export type EventRef = Pick<
  GuildEvent,
  'id' | 'guildId' | 'channelId' | 'messageId'
>;

export function isParticipant(
  event: Pick<GuildEvent, 'participants'>,
  userId: string | undefined,
): boolean {
  return (
    userId !== undefined && event.participants.some((p) => p.id === userId)
  );
}

/** Creators update and remove their own events; Administrator or Manage Guild any. */
export function canManageEvent(
  creatorId: string | null,
  userId: string | undefined,
  canManageEvents: boolean,
): boolean {
  return (
    canManageEvents ||
    (userId !== undefined && creatorId !== null && creatorId === userId)
  );
}

export function useGuildEvents(guildId: string) {
  return useQuery({
    queryKey: guildEventsQueryKey(guildId),
    queryFn: () => request<GuildEvent[]>(`/api/v1/guilds/${guildId}/events`),
    enabled: guildId !== '',
  });
}

/**
 * One event, seeded from the guild list when it is there. The guild socket
 * keeps it current, so it is not refetched on focus.
 */
export function useEvent(eventId: string, guildId: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: eventQueryKey(eventId),
    queryFn: () => request<GuildEvent>(`/api/v1/events/${eventId}`),
    initialData: () =>
      queryClient
        .getQueryData<GuildEvent[]>(guildEventsQueryKey(guildId))
        ?.find((event) => event.id === eventId),
    initialDataUpdatedAt: () =>
      queryClient.getQueryState(guildEventsQueryKey(guildId))?.dataUpdatedAt,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export function useCreateEvent(channelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateEventInput) =>
      request<CreatedEvent>(`/api/v1/channels/${channelId}/events`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: ({ event, message }) => {
      queryClient.setQueryData<MessageHistory>(
        messagesQueryKey(channelId),
        (current) => upsertIncoming(current, message),
      );
      applyEvent(queryClient, event);
    },
  });
}

export function useUpdateEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      eventId,
      changes,
    }: {
      eventId: string;
      changes: EventChanges;
    }) =>
      request<UpdatedEvent>(`/api/v1/events/${eventId}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      }),
    onSuccess: ({ event, message }) => {
      if (message) {
        queryClient.setQueryData<MessageHistory>(
          messagesQueryKey(message.channelId),
          (current) => replaceMessage(current, message),
        );
      }
      applyEvent(queryClient, event);
    },
  });
}

export function useEventParticipation(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (join: boolean) =>
      request<GuildEvent>(`/api/v1/events/${eventId}/participants/me`, {
        method: join ? 'PUT' : 'DELETE',
      }),
    onMutate: async (join) => {
      const key = eventQueryKey(eventId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<GuildEvent>(key);
      const profile =
        queryClient.getQueryData<UserProfile>(currentUserQueryKey);
      if (previous && profile) {
        const others = previous.participants.filter(
          (participant) => participant.id !== profile.id,
        );
        queryClient.setQueryData<GuildEvent>(key, {
          ...previous,
          participants: join
            ? [
                ...others,
                {
                  id: profile.id,
                  username: profile.username,
                  displayName: profile.displayName,
                  avatarUrl: profile.avatarUrl,
                },
              ]
            : others,
        });
      }
      return { previous };
    },
    onError: (_error, _join, context) => {
      if (context?.previous) {
        queryClient.setQueryData(eventQueryKey(eventId), context.previous);
      }
    },
    onSuccess: (event) => {
      applyEvent(queryClient, event);
    },
  });
}

export function useRemoveEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (event: EventRef) =>
      request<void>(`/api/v1/events/${event.id}`, { method: 'DELETE' }),
    onSuccess: (_result, event) => {
      if (event.messageId) {
        const messageId = event.messageId;
        queryClient.setQueryData<MessageHistory>(
          messagesQueryKey(event.channelId),
          (current) =>
            markDeleted(current, messageId, new Date().toISOString()),
        );
      }
      forgetEvent(queryClient, event);
    },
  });
}
