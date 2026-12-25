import { Avatar } from '../Avatar/Avatar';
import styles from './HallHeading.module.scss';

export type HallHeadingProps = {
  title: string;
  subtitle: string;
  /** Names the crest's initials; the title when left out. */
  crestName?: string;
  crestUrl?: string | null;
};

// The bundled Cinzel file only covers Latin-1. Other letters would fall back
// one by one, so a title that needs them uses the system font throughout.
const BRAND_FONT_TEXT = /^[\u0020-\u00ff]*$/;

/** Crest, title and greeting at the top of the home screens. */
export function HallHeading({
  title,
  subtitle,
  crestName = title,
  crestUrl = null,
}: HallHeadingProps): React.JSX.Element {
  return (
    <header className={styles.heading}>
      <span className={styles.crest}>
        <Avatar name={crestName} src={crestUrl} size="xl" decorative />
      </span>
      <h1
        className={[
          styles.title,
          BRAND_FONT_TEXT.test(title) ? styles.brandFont : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {title}
      </h1>
      <p className={styles.subtitle}>{subtitle}</p>
      <span className={styles.ornament} aria-hidden="true">
        <span className={styles.diamond} />
      </span>
    </header>
  );
}
