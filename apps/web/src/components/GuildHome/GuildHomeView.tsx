import { useId } from 'react';
import type { Channel } from '../../api/channels';
import type { GuildEvent } from '../../api/events';
import { formatStartsIn } from '../../events/event-time';
import { Button } from '../Button/Button';
import { LiveEventCard } from '../EventCard/LiveEventCard';
import {
  eventPartOf,
  pickHighlight,
  type GameGroup,
  type Highlight,
  type MissedChannel,
} from './GuildHome.utils';
import { MissedCard } from './MissedCard';
import { PlayerAvatars, PlayingCard } from './PlayingCard';
import styles from './GuildHome.module.scss';

export type GuildHomeViewProps = {
  guildId: string;
  currentUserId: string;
  now: Date;
  /** The guild's text channels; at least one. */
  channels: Channel[];
  events: GuildEvent[];
  missed: MissedChannel[];
  games: GameGroup[];
  complete: boolean;
  onOpenChannel: (channelId: string, messageId?: string) => void;
};

/** One thing worth doing now, then cards for whatever else is going on. */
export function GuildHomeView({
  guildId,
  currentUserId,
  now,
  channels,
  events,
  missed,
  games,
  complete,
  onOpenChannel,
}: GuildHomeViewProps): React.JSX.Element {
  const highlightId = useId();
  const nextEventId = useId();
  const highlight = pickHighlight({
    events,
    missed,
    games,
    currentUserId,
    now,
    complete,
  });
  // What is highlighted is not repeated in the cards.
  const nextEvent = events.find(
    (event) => highlight.kind !== 'event' || event.id !== highlight.event.id,
  );
  const otherMissed = missed.filter(
    (entry) => highlight.kind !== 'missed' || entry !== highlight.missed,
  );
  const otherGames = games.filter(
    (game) => highlight.kind !== 'playing' || game !== highlight.game,
  );

  return (
    <>
      <section className={styles.highlight} aria-labelledby={highlightId}>
        <h2 className={styles.highlightTitle} id={highlightId}>
          {highlightTitle(highlight, now)}
        </h2>
        {highlight.kind === 'event' ? (
          <div className={styles.event}>
            <LiveEventCard
              key={highlight.event.id}
              part={eventPartOf(highlight.event)}
              guildId={guildId}
              currentUserId={currentUserId}
            />
          </div>
        ) : highlight.kind === 'missed' ? (
          <Button
            onClick={() =>
              onOpenChannel(
                highlight.missed.channel.id,
                highlight.missed.oldestMentionId ?? undefined,
              )
            }
          >
            {highlight.missed.oldestMentionId
              ? 'Go to the message'
              : `Open #${highlight.missed.channel.name}`}
          </Button>
        ) : highlight.kind === 'playing' ? (
          <PlayerAvatars members={highlight.game.members} />
        ) : (
          <>
            <p className={styles.note}>
              {highlight.kind === 'quiet'
                ? 'You are all caught up. Why not start something?'
                : 'Some of what is happening here could not be loaded.'}
            </p>
            <Button onClick={() => onOpenChannel(channels[0].id)}>
              {`Open #${channels[0].name}`}
            </Button>
          </>
        )}
      </section>
      {nextEvent || otherMissed.length > 0 || otherGames.length > 0 ? (
        <div className={styles.cards}>
          {nextEvent ? (
            <section
              className={[styles.card, styles.nextEvent].join(' ')}
              aria-labelledby={nextEventId}
            >
              <h2 className={styles.cardTitle} id={nextEventId}>
                {new Date(nextEvent.startsAt) <= now
                  ? 'Happening now'
                  : 'Next event'}
              </h2>
              <LiveEventCard
                key={nextEvent.id}
                part={eventPartOf(nextEvent)}
                guildId={guildId}
                currentUserId={currentUserId}
              />
            </section>
          ) : null}
          {otherMissed.length > 0 ? (
            <MissedCard missed={otherMissed} onOpenChannel={onOpenChannel} />
          ) : null}
          {otherGames.length > 0 ? <PlayingCard games={otherGames} /> : null}
        </div>
      ) : null}
    </>
  );
}

function highlightTitle(highlight: Highlight, now: Date): string {
  switch (highlight.kind) {
    case 'event':
      return highlight.live
        ? `${highlight.event.name} is live now`
        : `${highlight.event.name} starts ${formatStartsIn(highlight.event.startsAt, now)}`;
    case 'missed': {
      const { channel, mentionCount } = highlight.missed;
      if (mentionCount === 0) {
        return `New messages in #${channel.name}`;
      }
      return mentionCount === 1
        ? `You were mentioned in #${channel.name}`
        : `You were mentioned ${mentionCount} times in #${channel.name}`;
    }
    case 'playing': {
      const { members, name } = highlight.game;
      return members.length === 1
        ? `${members[0].displayName} is playing ${name}`
        : `${members.length} members are playing ${name}`;
    }
    case 'quiet':
      return 'All is quiet in the hall';
    case 'incomplete':
      return 'Step into the hall';
  }
}
