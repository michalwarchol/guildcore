import styles from './NowPlaying.module.scss';

type NowPlayingProps = {
  game: string;
  className?: string;
};

/** A compact "Playing …" line for a member who is in a Steam game. */
export function NowPlaying({
  game,
  className,
}: NowPlayingProps): React.JSX.Element {
  return (
    <span
      className={[styles.playing, className].filter(Boolean).join(' ')}
      title={`Playing ${game}`}
    >
      <span className={styles.dot} aria-hidden="true" />
      <span className={styles.text}>
        Playing <span className={styles.game}>{game}</span>
      </span>
    </span>
  );
}
