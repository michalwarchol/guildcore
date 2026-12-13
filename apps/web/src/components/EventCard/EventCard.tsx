import { useId } from 'react';
import { isParticipant, type GuildEvent } from '../../api/events';
import { authorName, type EventPart } from '../../api/messages';
import {
  eventStatus,
  formatDuration,
  formatEventRange,
} from '../../events/event-time';
import { Avatar } from '../Avatar/Avatar';
import { Checkbox } from '../Checkbox/Checkbox';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import styles from './EventCard.module.scss';

const AVATARS_SHOWN = 5;

export type EventCardProps = {
  /** What the message recorded when the event was posted. */
  part: EventPart;
  /** Live data; without it the card shows the snapshot and cannot be joined. */
  event?: GuildEvent;
  currentUserId?: string;
  now?: Date;
  busy?: boolean;
  error?: string | null;
  onJoinChange?: (join: boolean) => void;
  locale?: string;
};

type Badge = { label: string; tone: 'upcoming' | 'live' | 'full' | 'ended' };

export function EventCard({
  part,
  event,
  currentUserId,
  now = new Date(),
  busy = false,
  error = null,
  onJoinChange,
  locale,
}: EventCardProps): React.JSX.Element {
  const titleId = useId();
  const checkboxId = useId();
  const startsAt = event?.startsAt ?? part.startsAt;
  const durationMinutes = event?.durationMinutes ?? part.durationMinutes;
  const maxSlots = event?.maxSlots ?? part.maxSlots;
  const description = event?.description ?? part.description;
  const participants = event?.participants ?? [];
  const taken = participants.length;
  const status = eventStatus(startsAt, durationMinutes, now);
  const joined = event ? isParticipant(event, currentUserId) : false;
  const full = event !== undefined && taken >= maxSlots;
  const ended = status === 'ended';
  const badge = badgeFor(status, full);
  const hidden = participants.length - AVATARS_SHOWN;

  return (
    <section
      className={[styles.card, ended ? styles.ended : '']
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={titleId}
    >
      <header className={styles.header}>
        <span className={styles.icon} aria-hidden="true">
          <Icon name={Icons.Calendar} />
        </span>
        <h3 className={styles.title} id={titleId}>
          {event?.name ?? part.name}
        </h3>
        <span className={[styles.badge, styles[badge.tone]].join(' ')}>
          {badge.label}
        </span>
      </header>
      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt>When</dt>
          <dd>
            <time dateTime={startsAt}>
              {formatEventRange(startsAt, durationMinutes, locale)}
            </time>
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>Duration</dt>
          <dd>{formatDuration(durationMinutes)}</dd>
        </div>
        <div className={styles.fact}>
          <dt>Slots</dt>
          <dd>{event ? `${taken} / ${maxSlots}` : `${maxSlots} max`}</dd>
        </div>
        {event ? (
          <div className={styles.fact}>
            <dt>Host</dt>
            <dd>{authorName(event.creator)}</dd>
          </div>
        ) : null}
      </dl>
      {description ? <p className={styles.description}>{description}</p> : null}
      {participants.length > 0 ? (
        <ul className={styles.participants} aria-label="Going">
          {participants.slice(0, AVATARS_SHOWN).map((person) => (
            <li key={person.id} title={person.displayName}>
              <Avatar
                name={person.displayName}
                src={person.avatarUrl}
                size="sm"
                decorative
              />
              <span className={styles.srOnly}>{person.displayName}</span>
            </li>
          ))}
          {hidden > 0 ? (
            <li className={styles.more}>
              <span aria-hidden="true">+{hidden}</span>
              <span className={styles.srOnly}>and {hidden} more</span>
            </li>
          ) : null}
        </ul>
      ) : null}
      <footer className={styles.footer}>
        <Checkbox
          id={checkboxId}
          label="Going"
          description={joinHint({
            event,
            ended,
            full,
            joined,
            taken,
            maxSlots,
          })}
          checked={joined}
          disabled={
            !onJoinChange || !event || ended || busy || (full && !joined)
          }
          aria-busy={busy || undefined}
          onChange={(join) => onJoinChange?.(join)}
        />
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </footer>
    </section>
  );
}

function badgeFor(
  status: ReturnType<typeof eventStatus>,
  full: boolean,
): Badge {
  if (status === 'ended') {
    return { label: 'Ended', tone: 'ended' };
  }
  if (status === 'live') {
    return { label: 'Live', tone: 'live' };
  }
  if (full) {
    return { label: 'Full', tone: 'full' };
  }
  return { label: 'Upcoming', tone: 'upcoming' };
}

function joinHint({
  event,
  ended,
  full,
  joined,
  taken,
  maxSlots,
}: {
  event: GuildEvent | undefined;
  ended: boolean;
  full: boolean;
  joined: boolean;
  taken: number;
  maxSlots: number;
}): string {
  if (!event) {
    return 'Loading who is going';
  }
  if (ended) {
    return 'This event has ended';
  }
  if (full && !joined) {
    return 'This event is full';
  }
  return `${taken} of ${maxSlots} slots taken`;
}
