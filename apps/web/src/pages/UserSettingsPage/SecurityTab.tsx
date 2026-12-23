import type { ChangePasswordInput } from '../../api/auth';
import type { AuthActivity, SessionSummary } from '../../api/sessions';
import { ActivityList } from '../../components/ActivityList/ActivityList';
import { Button } from '../../components/Button/Button';
import { ChangePasswordForm } from '../../components/ChangePasswordForm/ChangePasswordForm';
import { LoadingIndicator } from '../../components/LoadingIndicator/LoadingIndicator';
import { SessionList } from '../../components/SessionList/SessionList';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import styles from './UserSettingsPage.module.scss';
import type { Loadable } from './UserSettingsPage.types';

export type SecurityTabProps = {
  sessions: Loadable<SessionSummary[]>;
  activity: Loadable<AuthActivity[]>;
  changingPassword: boolean;
  /** The session being signed out. */
  revokingId: string | null;
  revokeFailedId: string | null;
  revokingOthers: boolean;
  revokeOthersFailed: boolean;
  onChangePassword: (values: ChangePasswordInput) => Promise<void>;
  onRevoke: (sessionId: string) => void;
  onRevokeOthers: () => void;
};

export function SecurityTab({
  sessions,
  activity,
  changingPassword,
  revokingId,
  revokeFailedId,
  revokingOthers,
  revokeOthersFailed,
  onChangePassword,
  onRevoke,
  onRevokeOthers,
}: SecurityTabProps): React.JSX.Element {
  const hasOtherSessions =
    sessions.data?.some((session) => !session.current) ?? false;

  return (
    <>
      <SettingsSection title="Password">
        <p className={styles.note}>
          Changing your password signs you out on every other device.
        </p>
        <ChangePasswordForm
          pending={changingPassword}
          onSubmit={onChangePassword}
        />
      </SettingsSection>
      <SettingsSection
        title="Active sessions"
        action={
          hasOtherSessions ? (
            <Button
              type="button"
              variant="outline"
              disabled={revokingOthers}
              aria-busy={revokingOthers}
              onClick={onRevokeOthers}
            >
              Sign out all other sessions
            </Button>
          ) : null
        }
      >
        <p className={styles.note}>
          Devices and browsers where you are signed in. Sign out any you do not
          recognise and change your password.
        </p>
        {sessions.loading ? (
          <p className={styles.status}>
            <LoadingIndicator label="Loading sessions" />
          </p>
        ) : null}
        {sessions.failed ? (
          <p className={styles.alert} role="alert">
            Sessions could not be loaded.
          </p>
        ) : null}
        {revokeOthersFailed ? (
          <p className={styles.alert} role="alert">
            Other sessions could not be signed out.
          </p>
        ) : null}
        {sessions.data ? (
          <SessionList
            sessions={sessions.data}
            pendingId={revokingId}
            failedId={revokeFailedId}
            onRevoke={onRevoke}
          />
        ) : null}
      </SettingsSection>
      <SettingsSection title="Recent activity">
        {activity.loading ? (
          <p className={styles.status}>
            <LoadingIndicator label="Loading activity" />
          </p>
        ) : null}
        {activity.failed ? (
          <p className={styles.alert} role="alert">
            Activity could not be loaded.
          </p>
        ) : null}
        {activity.data ? <ActivityList events={activity.data} /> : null}
      </SettingsSection>
    </>
  );
}
