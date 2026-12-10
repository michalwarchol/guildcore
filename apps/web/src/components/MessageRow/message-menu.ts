import type { Message } from '../../api/messages';
import type { MenuOption } from '../MenuButton/MenuButton';

export type MessageMenuHandlers = {
  onEdit: (message: Message) => void;
  onCopy: (message: Message) => void;
  onRemove: (message: Message) => void;
};

const EXCERPT_LIMIT = 140;

export function messageText(message: Message): string {
  return message.parts
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('');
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
