import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/errors';
import { eventQueryKey } from '../../api/event-cache';
import {
  useRemoveEvent,
  type EventDetails,
  type GuildEvent,
} from '../../api/events';
import type { EventPart, Message } from '../../api/messages';
import type { EventModalProps } from '../EventModal/EventModal';
import type { RemoveEventDialogProps } from '../RemoveEventDialog/RemoveEventDialog';

type PendingEventRemoval = {
  message: Message;
  event: EventPart;
};

export type EventActions = {
  beginCreate: () => void;
  beginUpdate: (event: EventPart) => void;
  beginRemove: (message: Message, event: EventPart) => void;
  modalProps: EventModalProps;
  removeDialogProps: RemoveEventDialogProps;
};

type Channel = { id: string; name: string; guildId: string };

/** Creating, updating and removing the events posted in a channel. */
export function useEventActions(channel: Channel): EventActions {
  const queryClient = useQueryClient();
  const removeEvent = useRemoveEvent();
  const [creating, setCreating] = useState(false);
  const [updating, setUpdating] = useState<EventDetails | null>(null);
  const [pendingRemoval, setPendingRemoval] =
    useState<PendingEventRemoval | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  function beginUpdate(part: EventPart): void {
    const live = queryClient.getQueryData<GuildEvent>(
      eventQueryKey(part.eventId),
    );
    setUpdating(live ?? { ...part, id: part.eventId, channelId: channel.id });
  }

  function closeModal(): void {
    setCreating(false);
    setUpdating(null);
  }

  function beginRemove(message: Message, event: EventPart): void {
    setRemoveError(null);
    setPendingRemoval({ message, event });
  }

  function closeRemoval(): void {
    setPendingRemoval(null);
    setRemoveError(null);
  }

  function confirmRemoval(): void {
    if (!pendingRemoval) {
      return;
    }
    const { message, event } = pendingRemoval;
    removeEvent.mutate(
      {
        id: event.eventId,
        guildId: channel.guildId,
        channelId: channel.id,
        messageId: message.id,
      },
      {
        onSuccess: closeRemoval,
        onError: (error) => {
          if (error instanceof ApiError && error.status === 404) {
            // Someone else removed it first; the socket tidies up the rest.
            closeRemoval();
            return;
          }
          setRemoveError('Event could not be removed.');
        },
      },
    );
  }

  return {
    beginCreate: () => setCreating(true),
    beginUpdate,
    beginRemove,
    modalProps: {
      channelId: channel.id,
      channelName: channel.name,
      event: updating,
      open: creating || updating !== null,
      onClose: closeModal,
    },
    removeDialogProps: {
      open: pendingRemoval !== null,
      eventName: pendingRemoval?.event.name ?? '',
      pending: removeEvent.isPending,
      error: removeError,
      onCancel: closeRemoval,
      onConfirm: confirmRemoval,
    },
  };
}
