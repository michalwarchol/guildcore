import { useId } from 'react';
import type { GuildMember } from '../../api/guilds';
import { Avatar } from '../Avatar/Avatar';
import type { GameGroup } from './GuildHome.utils';
import styles from './GuildHome.module.scss';

const AVATARS_SHOWN = 5;

/** Games members are playing on Steam right now. */
export function PlayingCard({
  games,
}: {
  games: GameGroup[];
}): React.JSX.Element {
  const titleId = useId();

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <h2 className={styles.cardTitle} id={titleId}>
        Playing now
      </h2>
      <ul className={styles.rows}>
        {games.map((game) => (
          <li key={game.gameId} className={styles.game}>
            <span className={styles.name}>{game.name}</span>
            <PlayerAvatars members={game.members} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PlayerAvatars({
  members,
}: {
  members: GuildMember[];
}): React.JSX.Element {
  const hidden = members.length - AVATARS_SHOWN;

  return (
    <ul className={styles.players} aria-label="Players">
      {members.slice(0, AVATARS_SHOWN).map((member) => (
        <li key={member.id} title={member.displayName}>
          <Avatar
            name={member.displayName}
            src={member.avatarUrl}
            size="sm"
            decorative
          />
          <span className={styles.srOnly}>{member.displayName}</span>
        </li>
      ))}
      {hidden > 0 ? (
        <li className={styles.meta}>
          <span aria-hidden="true">+{hidden}</span>
          <span className={styles.srOnly}>and {hidden} more</span>
        </li>
      ) : null}
    </ul>
  );
}
