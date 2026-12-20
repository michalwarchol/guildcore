import { useId } from 'react';
import type { MemberSteamProfile as SteamProfileData } from '../../api/steam';
import { NowPlaying } from '../NowPlaying/NowPlaying';
import { SteamGameList } from '../SteamGameList/SteamGameList';
import styles from './MemberSteamProfile.module.scss';

type MemberSteamProfileProps = {
  data: SteamProfileData;
  /** Viewing your own profile: there is nothing to compare with. */
  self: boolean;
};

const LIBRARY_MESSAGES = {
  private: 'Game details are private on Steam.',
  unavailable: 'Games could not be loaded from Steam right now.',
} as const;

const VIEWER_LIBRARY_MESSAGES = {
  not_linked:
    'Connect Steam in Settings → Account to see the games you both own.',
  private:
    'Your Steam game details are private, so shared games cannot be compared.',
  unavailable: 'Your Steam library could not be loaded right now.',
} as const;

export function MemberSteamProfile({
  data,
  self,
}: MemberSteamProfileProps): React.JSX.Element {
  const recentId = useId();
  const sharedId = useId();
  const { profile, games } = data;
  const personaName = profile.personaName ?? 'Steam account';

  return (
    <div className={styles.steam}>
      <div className={styles.identity}>
        {profile.avatarUrl ? (
          <img
            className={styles.avatar}
            src={profile.avatarUrl}
            alt=""
            width={40}
            height={40}
          />
        ) : (
          <span className={styles.avatar} aria-hidden="true" />
        )}
        <div className={styles.identityText}>
          <span className={styles.persona}>{personaName}</span>
          {profile.profileUrl ? (
            <a
              className={styles.link}
              href={profile.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              View Steam profile
            </a>
          ) : null}
        </div>
      </div>
      {profile.playing ? <NowPlaying game={profile.playing.name} /> : null}
      {profile.visibility === 'private' ? (
        <p className={styles.note}>
          This Steam profile is private, so its activity is not visible.
        </p>
      ) : null}
      {games.status === 'visible' ? (
        <>
          <section className={styles.group} aria-labelledby={recentId}>
            <h3 id={recentId}>Recently played</h3>
            <SteamGameList
              games={games.recent}
              label="Recently played"
              emptyMessage="Nothing played in the past two weeks."
            />
          </section>
          {self ? null : (
            <section className={styles.group} aria-labelledby={sharedId}>
              <h3 id={sharedId}>Games you both own</h3>
              {games.viewerLibrary === 'visible' ? (
                <SteamGameList
                  games={games.shared}
                  label="Games you both own"
                  emptyMessage="No games in common."
                />
              ) : (
                <p className={styles.note}>
                  {
                    VIEWER_LIBRARY_MESSAGES[
                      games.viewerLibrary ?? 'unavailable'
                    ]
                  }
                </p>
              )}
            </section>
          )}
        </>
      ) : (
        <p className={styles.note}>{LIBRARY_MESSAGES[games.status]}</p>
      )}
    </div>
  );
}
