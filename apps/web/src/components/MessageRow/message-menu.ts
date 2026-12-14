import type { EventPart, Message } from '../../api/messages';
import { eventMenuOptions } from '../EventRow/event-menu';
import type { MenuOption } from '../MenuButton/MenuButton';

export type MessageMenuHandlers = {
  onEdit: (message: Message) => void;
  onCopy: (message: Message) => void;
  onRemove: (message: Message) => void;
  /** Opens the form that updates the event a message announces. */
  onUpdateEvent?: (message: Message, event: EventPart) => void;
  /** Removes the event a message announces, and with it the message. */
  onRemoveEvent?: (message: Message, event: EventPart) => void;
  /** Administrator or Manage Guild: may update and remove anyone's event. */
  canManageEvents?: boolean;
  /** Pins the message in its channel; any member who can send may pin. */
  onPin?: (message: Message) => void;
  onUnpin?: (message: Message) => void;
};

const EXCERPT_LIMIT = 140;

export function messageText(message: Message): string {
  return message.parts
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('');
}

export function messageEvent(message: Message): EventPart | null {
  return message.parts.find((part) => part.type === 'event') ?? null;
}

export function messageExcerpt(text: string): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= EXCERPT_LIMIT) {
    return singleLine;
  }
  return `${singleLine.slice(0, EXCERPT_LIMIT - 1)}…`;
}

export function messageMenuOptions(
  message: Message,
  currentUserId: string,
  handlers: MessageMenuHandlers,
  now: Date = new Date(),
): MenuOption[] | undefined {
  if (message.deletedAt !== null || message.pending) {
    return undefined;
  }
  const pin = pinOption(message, handlers);
  const event = messageEvent(message);
  if (event) {
    // An event message has no text to copy or edit; it goes with its event.
    const canManage =
      handlers.canManageEvents === true || message.author?.id === currentUserId;
    const { onUpdateEvent, onRemoveEvent } = handlers;
    const eventOptions = canManage
      ? (eventMenuOptions(
          event,
          {
            onUpdate: onUpdateEvent && (() => onUpdateEvent(message, event)),
            onRemove: onRemoveEvent && (() => onRemoveEvent(message, event)),
          },
          now,
        ) ?? [])
      : [];
    const options = pin
      ? [{ ...pin, divider: eventOptions.length > 0 }, ...eventOptions]
      : eventOptions;
    return options.length > 0 ? options : undefined;
  }
  const copy: MenuOption = {
    id: 'copy',
    label: 'Copy text',
    onClick: () => handlers.onCopy(message),
  };
  if (message.author?.id !== currentUserId) {
    return pin ? [copy, pin] : [copy];
  }
  const middle = pin ? [copy, pin] : [copy];
  const lastMiddle = middle.length - 1;
  return [
    {
      id: 'edit',
      label: 'Edit',
      onClick: () => handlers.onEdit(message),
    },
    ...middle.map((option, index) =>
      index === lastMiddle ? { ...option, divider: true } : option,
    ),
    {
      id: 'remove',
      label: 'Remove',
      variant: 'danger',
      onClick: () => handlers.onRemove(message),
    },
  ];
}

function pinOption(
  message: Message,
  handlers: MessageMenuHandlers,
): MenuOption | null {
  const { onPin, onUnpin } = handlers;
  if (message.pinnedAt !== null) {
    return onUnpin
      ? { id: 'unpin', label: 'Unpin message', onClick: () => onUnpin(message) }
      : null;
  }
  return onPin
    ? { id: 'pin', label: 'Pin message', onClick: () => onPin(message) }
    : null;
}
