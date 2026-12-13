import { ApiError } from '../../api/errors';
import { useEvent, useEventParticipation } from '../../api/events';
import type { EventPart } from '../../api/messages';
import { useNow } from '../../events/use-now';
import { EventCard } from './EventCard';

type LiveEventCardProps = {
  part: EventPart;
  guildId: string;
  currentUserId?: string;
};

/** An EventCard wired to the event's live participants. */
export function LiveEventCard({
  part,
  guildId,
  currentUserId,
}: LiveEventCardProps): React.JSX.Element {
  const eventQuery = useEvent(part.eventId, guildId);
  const participation = useEventParticipation(part.eventId);
  const now = useNow();

  return (
    <EventCard
      part={part}
      event={eventQuery.data}
      currentUserId={currentUserId}
      now={now}
      busy={participation.isPending}
      error={
        participation.isError ? participationMessage(participation.error) : null
      }
      onJoinChange={(join) => {
        participation.mutate(join);
      }}
    />
  );
}

function participationMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      return 'This event is full or has ended.';
    }
    if (error.status === 404) {
      return 'This event no longer exists.';
    }
  }
  return 'Your place could not be updated.';
}
