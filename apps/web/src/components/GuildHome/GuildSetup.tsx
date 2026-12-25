import { useId, useState } from 'react';
import { Button } from '../Button/Button';
import { CreateChannelModal } from '../CreateChannelModal/CreateChannelModal';
import styles from './GuildHome.module.scss';

type GuildSetupProps = {
  guildId: string;
  canManage: boolean;
  onInvite: () => void;
  invitePending: boolean;
};

/** First steps for a guild without a text channel. */
export function GuildSetup({
  guildId,
  canManage,
  onInvite,
  invitePending,
}: GuildSetupProps): React.JSX.Element {
  const titleId = useId();
  const [creatingChannel, setCreatingChannel] = useState(false);
  const inviteButton = (
    <Button
      variant="outline"
      onClick={onInvite}
      disabled={invitePending}
      aria-busy={invitePending}
    >
      Invite people
    </Button>
  );

  if (!canManage) {
    return (
      <section className={styles.highlight} aria-labelledby={titleId}>
        <h2 className={styles.highlightTitle} id={titleId}>
          No text channels yet
        </h2>
        <p className={styles.note}>
          The hall is still being furnished. You can bring friends along in the
          meantime.
        </p>
        {inviteButton}
      </section>
    );
  }

  return (
    <section className={styles.highlight} aria-labelledby={titleId}>
      <h2 className={styles.highlightTitle} id={titleId}>
        Raise your guild hall
      </h2>
      <ol className={styles.steps}>
        <li className={styles.step}>
          <div>
            <h3 className={styles.stepTitle}>Open the first text channel</h3>
            <p className={styles.note}>A place to talk and plan events.</p>
          </div>
          <Button onClick={() => setCreatingChannel(true)}>
            Create a channel
          </Button>
        </li>
        <li className={styles.step}>
          <div>
            <h3 className={styles.stepTitle}>Gather your people</h3>
            <p className={styles.note}>
              Copy an invite link and send it to friends.
            </p>
          </div>
          {inviteButton}
        </li>
      </ol>
      <CreateChannelModal
        guildId={guildId}
        open={creatingChannel}
        onClose={() => setCreatingChannel(false)}
      />
    </section>
  );
}
