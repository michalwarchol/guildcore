import type { EventPart, Message } from '../../api/messages';
import type { MenuOption } from '../MenuButton/MenuButton';

export type MessageMenuHandlers = {
  onEdit: (message: Message) => void;
  onCopy: (message: Message) => void;
  onRemove: (message: Message) => void;
  /** Removes the event a message announces, and with it the message. */
  onRemoveEvent?: (message: Message, event: EventPart) => void;
  /** Administrator or Manage Guild: may remove anyone's event. */
  canManageEvents?: boolean;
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
): MenuOption[] | undefined {
  if (message.deletedAt !== null || message.pending) {
    return undefined;
  }
  const event = messageEvent(message);
  if (event) {
    // An event message has no text to copy or edit; it goes with its event.
    const mayRemove =
      handlers.canManageEvents === true || message.author.id === currentUserId;
    const onRemoveEvent = handlers.onRemoveEvent;
    return mayRemove && onRemoveEvent
      ? [
          {
            id: 'remove-event',
            label: 'Remove event',
            variant: 'danger',
            onClick: () => onRemoveEvent(message, event),
          },
        ]
      : undefined;
  }
  const copy: MenuOption = {
    id: 'copy',
    label: 'Copy text',
    onClick: () => handlers.onCopy(message),
  };
  if (message.author.id !== currentUserId) {
    return [copy];
  }
  return [
    {
      id: 'edit',
      label: 'Edit',
      onClick: () => handlers.onEdit(message),
    },
    { ...copy, divider: true },
    {
      id: 'remove',
      label: 'Remove',
      variant: 'danger',
      onClick: () => handlers.onRemove(message),
    },
  ];
}
