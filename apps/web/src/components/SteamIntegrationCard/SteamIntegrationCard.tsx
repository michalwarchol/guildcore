import { useId } from 'react';
import type { SteamIntegration } from '../../api/steam';
import { Button } from '../Button/Button';
import { Checkbox } from '../Checkbox/Checkbox';
import { LoadingIndicator } from '../LoadingIndicator/LoadingIndicator';
import styles from './SteamIntegrationCard.module.scss';

type SteamIntegrationCardProps = {
  integration: SteamIntegration | undefined;
  loadError?: boolean;
  connecting?: boolean;
  waitingForBrowser?: boolean;
  savingVisibility?: boolean;
  onConnect: () => void;
  onShowOnProfileChange: (show: boolean) => void;
  onDisconnect: () => void;
};

const VISIBILITY_NOTES = {
  public: null,
  private:
    'Your Steam profile is private, so members cannot see what you are playing or your games. Make it public on Steam to share them.',
  unknown: 'Steam profile details are not available right now.',
} as const;

export function SteamIntegrationCard({
  integration,
  loadError = false,
  connecting = false,
  waitingForBrowser = false,
  savingVisibility = false,
  onConnect,
  onShowOnProfileChange,
  onDisconnect,
}: SteamIntegrationCardProps): React.JSX.Element {
  const titleId = useId();
  const showId = useId();

  return (
    <article className={styles.card} aria-labelledby={titleId}>
      <header className={styles.header}>
        <h3 id={titleId}>Steam</h3>
        {integration?.linked ? (
          <span className={styles.badge}>Connected</span>
        ) : null}
      </header>
      {loadError ? (
        <p className={styles.alert} role="alert">
          Steam connection could not be loaded.
        </p>
      ) : !integration ? (
        <p className={styles.note}>
          <LoadingIndicator label="Loading Steam connection" />
        </p>
      ) : !integration.linked ? (
        <>
          <p className={styles.note}>
            Connect your Steam account to sign in with Steam, and to show
            members of your guilds what you are playing and which games you
            share. Guildcore only reads your SteamID and public Steam profile.
          </p>
          <div>
            <Button
              type="button"
              onClick={onConnect}
              disabled={connecting}
              aria-busy={connecting}
            >
              {connecting ? 'Opening Steam' : 'Connect Steam'}
            </Button>
          </div>
          {waitingForBrowser ? (
            <p className={styles.note} role="status">
              Finish connecting Steam in your browser.
            </p>
          ) : null}
        </>
      ) : (
        <>
          <div className={styles.identity}>
            {integration.avatarUrl ? (
              <img
                className={styles.avatar}
                src={integration.avatarUrl}
                alt=""
                width={48}
                height={48}
              />
            ) : (
              <span className={styles.avatar} aria-hidden="true" />
            )}
            <div className={styles.identityText}>
              <span className={styles.persona}>
                {integration.personaName ?? 'Steam account'}
              </span>
              <span className={styles.steamId}>
                SteamID {integration.steamId}
              </span>
              {integration.profileUrl ? (
                <a
                  className={styles.link}
                  href={integration.profileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View Steam profile
                </a>
              ) : null}
            </div>
          </div>
          {VISIBILITY_NOTES[integration.visibility] ? (
            <p className={styles.note}>
              {VISIBILITY_NOTES[integration.visibility]}
            </p>
          ) : null}
          <Checkbox
            id={showId}
            label="Show on my profile"
            description="Members of your guilds can see your Steam account, what you are playing, and your games."
            checked={integration.showOnProfile}
            disabled={savingVisibility}
            onChange={onShowOnProfileChange}
          />
          <div>
            <Button type="button" variant="outline" onClick={onDisconnect}>
              Disconnect Steam
            </Button>
          </div>
        </>
      )}
    </article>
  );
}
