import { useEffect, useId, useState } from 'react';
import { useChannelTree, type ChannelTree } from '../../api/channels';
import { dropEnded } from '../../api/event-cache';
import {
  canManageEvent,
  useGuildEvents,
  useRemoveEvent,
  type GuildEvent,
} from '../../api/events';
import { useGuildMembers } from '../../api/guilds';
import { useNow } from '../../events/use-now';
import { EventModal } from '../EventModal/EventModal';
import { eventMenuOptions } from '../EventRow/event-menu';
import { EventRow } from '../EventRow/EventRow';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import { RemoveEventDialog } from '../RemoveEventDialog/RemoveEventDialog';
import styles from './EventSection.module.scss';

export type EventSectionProps = {
  guildId: string;
  currentUserId?: string;
};

/** Upcoming and running events across the guild's channels. */
export function EventSection({
  guildId,
  currentUserId,
}: EventSectionProps): React.JSX.Element {
  const headingId = useId();
  const eventsQuery = useGuildEvents(guildId);
  const channelsQuery = useChannelTree(guildId);
  const membersQuery = useGuildMembers(guildId);
  const removeEvent = useRemoveEvent();
  const now = useNow();
  const [updating, setUpdating] = useState<GuildEvent | null>(null);
  const [pending, setPending] = useState<GuildEvent | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const canManageEvents = membersQuery.data?.canManageMembers ?? false;
  const names = channelNames(channelsQuery.data);
  const events = eventsQuery.data ? dropEnded(eventsQuery.data, now) : null;

  useEffect(() => {
    setUpdating(null);
    setPending(null);
    setRemoveError(null);
  }, [guildId]);

  function closeDialog(): void {
    setPending(null);
    setRemoveError(null);
  }

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 className={styles.heading} id={headingId}>
        Events
      </h2>
      {eventsQuery.isError ? (
        <p className={styles.alert} role="alert">
          Events could not be loaded.
        </p>
      ) : !events ? (
        <p className={styles.status}>
          <LoadingIndicator label="Loading events" />
        </p>
      ) : events.length === 0 ? (
        <p className={styles.status}>No upcoming events</p>
      ) : (
        <ul className={styles.events}>
          {events.map((event) => (
            <li key={event.id}>
              <EventRow
                event={event}
                channelName={names.get(event.channelId)}
                currentUserId={currentUserId}
                now={now}
                options={
                  canManageEvent(
                    event.creator?.id ?? null,
                    currentUserId,
                    canManageEvents,
                  )
                    ? eventMenuOptions(
                        event,
                        {
                          onUpdate: () => setUpdating(event),
                          onRemove: () => {
                            setRemoveError(null);
                            setPending(event);
                          },
                        },
                        now,
                      )
                    : undefined
                }
              />
            </li>
          ))}
        </ul>
      )}
      {updating ? (
        <EventModal
          channelId={updating.channelId}
          event={updating}
          open
          onClose={() => setUpdating(null)}
        />
      ) : null}
      <RemoveEventDialog
        open={pending !== null}
        eventName={pending?.name ?? ''}
        pending={removeEvent.isPending}
        error={removeError}
        onCancel={closeDialog}
        onConfirm={() => {
          if (!pending) {
            return;
          }
          removeEvent.mutate(pending, {
            onSuccess: closeDialog,
            onError: () => setRemoveError('Event could not be removed.'),
          });
        }}
      />
    </section>
  );
}

function channelNames(tree: ChannelTree | undefined): Map<string, string> {
  const channels = [
    ...(tree?.channels ?? []),
    ...(tree?.sections.flatMap((section) => section.channels) ?? []),
  ];
  return new Map(channels.map((channel) => [channel.id, channel.name]));
}
