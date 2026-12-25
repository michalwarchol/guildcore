import { Button } from '../Button/Button';
import { HallHeading } from '../HallHeading/HallHeading';
import styles from './WelcomeHome.module.scss';

export type WelcomeHomeProps = {
  displayName: string;
  onCreateGuild: () => void;
};

/** The home screen of someone who is not in any guild yet. */
export function WelcomeHome({
  displayName,
  onCreateGuild,
}: WelcomeHomeProps): React.JSX.Element {
  return (
    <div className={styles.welcome}>
      <HallHeading
        title="Welcome to Guildcore"
        crestName="Guildcore"
        subtitle={`Good to have you here, ${displayName}`}
      />
      <p className={styles.text}>
        A guild is a home for the people you play with: a place to talk, plan
        events and see who is around.
      </p>
      <Button onClick={onCreateGuild}>Create a guild</Button>
      <p className={styles.hint}>
        Joining friends? Ask them for an invite link and open it here to enter
        their guild.
      </p>
    </div>
  );
}
