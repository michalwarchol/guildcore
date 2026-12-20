import signInThroughSteam from './sign-in-through-steam.png';
import styles from './SteamSignInButton.module.scss';

type SteamSignInButtonProps = {
  onClick: () => void;
  loading?: boolean;
};

/** Valve's own "Sign in through Steam" image, which Steam asks sites to use. */
export function SteamSignInButton({
  onClick,
  loading = false,
}: SteamSignInButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className={styles.button}
      aria-busy={loading}
      aria-disabled={loading}
      onClick={() => {
        if (!loading) {
          onClick();
        }
      }}
    >
      <img
        src={signInThroughSteam}
        alt={loading ? 'Opening Steam' : 'Sign in through Steam'}
        width={180}
        height={35}
      />
    </button>
  );
}
