import type { SteamGame } from '../../api/steam';
import { describePlaytime } from './format-playtime';
import styles from './SteamGameList.module.scss';

type SteamGameListProps = {
  games: SteamGame[];
  emptyMessage: string;
  label: string;
};

export function SteamGameList({
  games,
  emptyMessage,
  label,
}: SteamGameListProps): React.JSX.Element {
  if (games.length === 0) {
    return <p className={styles.empty}>{emptyMessage}</p>;
  }
  return (
    <ul className={styles.list} aria-label={label}>
      {games.map((game) => (
        <li key={game.appId} className={styles.game}>
          {game.iconUrl ? (
            <img
              className={styles.icon}
              src={game.iconUrl}
              alt=""
              width={32}
              height={32}
              loading="lazy"
            />
          ) : (
            <span className={styles.icon} aria-hidden="true" />
          )}
          <span className={styles.text}>
            <span className={styles.name}>{game.name}</span>
            <span className={styles.playtime}>
              {describePlaytime(
                game.playtimeMinutes,
                game.playtime2WeeksMinutes,
              )}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
