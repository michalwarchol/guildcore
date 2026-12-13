import { isParticipant, type GuildEvent } from '../../api/events';
import { eventStatus, formatEventStart } from '../../events/event-time';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { MenuButton, type MenuOption } from '../MenuButton/MenuButton';
import styles from './EventRow.module.scss';

export type EventRowProps = {
  event: GuildEvent;
  channelName?: string;
  currentUserId?: string;
  options?: MenuOption[];
  now?: Date;
  locale?: string;
};

export function EventRow({
  event,
  channelName,
  currentUserId,
  options,
  now = new Date(),
  locale,
}: EventRowProps): React.JSX.Element {
  const live =
    eventStatus(event.startsAt, event.durationMinutes, now) === 'live';
  const going = isParticipant(event, currentUserId);
  const taken = event.participants.length;

  return (
    <div className={styles.row}>
      <span className={styles.icon} aria-hidden="true">
        <Icon name={Icons.Calendar} />
      </span>
      <div className={styles.body}>
        <p className={styles.name}>
          {event.name}
          {live ? <span className={styles.live}>Live</span> : null}
        </p>
        <p className={styles.meta}>
          {channelName ? <span>#{channelName} · </span> : null}
          <time dateTime={event.startsAt}>
            {formatEventStart(event.startsAt, locale)}
          </time>
        </p>
        <p className={styles.meta}>
          <span className={styles.slots}>
            <Icon name={Icons.Users} />
            <span>
              {taken}/{event.maxSlots}
              <span className={styles.srOnly}> slots taken</span>
            </span>
          </span>
          {going ? <span className={styles.going}>Going</span> : null}
        </p>
      </div>
      {options && options.length > 0 ? (
        <div className={styles.actions}>
          <MenuButton label={`Actions for ${event.name}`} options={options} />
        </div>
      ) : null}
    </div>
  );
}
