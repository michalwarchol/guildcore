import { useId } from 'react';
import type { MissedChannel } from './GuildHome.utils';
import styles from './GuildHome.module.scss';

const ROWS_SHOWN = 5;

type MissedCardProps = {
  missed: MissedChannel[];
  onOpenChannel: (channelId: string, messageId?: string) => void;
};

/** Channels with unread mentions or messages, each opening its channel. */
export function MissedCard({
  missed,
  onOpenChannel,
}: MissedCardProps): React.JSX.Element {
  const titleId = useId();
  const hidden = missed.length - ROWS_SHOWN;

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h2 className={styles.cardTitle} id={titleId}>
        What you missed
      </h2>
      <ul className={styles.rows}>
        {missed
          .slice(0, ROWS_SHOWN)
          .map(({ channel, mentionCount, oldestMentionId }) => (
            <li key={channel.id}>
              <button
                type="button"
                className={styles.channel}
                onClick={() =>
                  onOpenChannel(channel.id, oldestMentionId ?? undefined)
                }
              >
                <span aria-hidden="true">{channel.emoji}</span>
                <span className={styles.name}>{channel.name}</span>
                <span className={mentionCount > 0 ? styles.badge : styles.meta}>
                  {mentionCount === 0
                    ? 'New messages'
                    : mentionCount === 1
                      ? '1 mention'
                      : `${mentionCount} mentions`}
                </span>
              </button>
            </li>
          ))}
      </ul>
      {hidden > 0 ? <p className={styles.meta}>and {hidden} more</p> : null}
    </section>
  );
}
