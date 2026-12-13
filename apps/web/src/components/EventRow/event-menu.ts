import type { GuildEvent } from '../../api/events';
import { eventStatus } from '../../events/event-time';
import type { MenuOption } from '../MenuButton/MenuButton';

/**
 * Menu for someone who may manage the event, in the chat and the sidebar.
 * An event can be updated until it starts, and removed at any time.
 */
export function eventMenuOptions(
  event: Pick<GuildEvent, 'startsAt' | 'durationMinutes'>,
  handlers: { onUpdate?: () => void; onRemove?: () => void },
  now: Date = new Date(),
): MenuOption[] | undefined {
  const options: MenuOption[] = [];
  const upcoming =
    eventStatus(event.startsAt, event.durationMinutes, now) === 'upcoming';
  if (handlers.onUpdate && upcoming) {
    options.push({
      id: 'update-event',
      label: 'Update event',
      divider: handlers.onRemove !== undefined,
      onClick: handlers.onUpdate,
    });
  }
  if (handlers.onRemove) {
    options.push({
      id: 'remove-event',
      label: 'Remove event',
      variant: 'danger',
      onClick: handlers.onRemove,
    });
  }
  return options.length > 0 ? options : undefined;
}
