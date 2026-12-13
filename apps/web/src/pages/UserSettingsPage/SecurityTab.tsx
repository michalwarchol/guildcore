import { useId, useState } from 'react';
import { useChangePassword, type ChangePasswordInput } from '../../api/auth';
import {
  useAuthActivity,
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
} from '../../api/sessions';
import { ActivityList } from '../../components/ActivityList/ActivityList';
import { Button } from '../../components/Button/Button';
import { ChangePasswordForm } from '../../components/ChangePasswordForm/ChangePasswordForm';
import { SessionList } from '../../components/SessionList/SessionList';
import styles from './UserSettingsPage.module.scss';

export function SecurityTab(): React.JSX.Element {
  const passwordTitleId = useId();
  const sessionsTitleId = useId();
  const activityTitleId = useId();
  const changePassword = useChangePassword();
  const sessionsQuery = useSessions();
  const activityQuery = useAuthActivity();
  const revokeSession = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const [revokeFailedId, setRevokeFailedId] = useState<string | null>(null);
  const [revokeOthersFailed, setRevokeOthersFailed] = useState(false);
  const otherSessions =
    sessionsQuery.data?.filter((session) => !session.current) ?? [];

  async function submitPassword(values: ChangePasswordInput): Promise<void> {
    await changePassword.mutateAsync(values);
  }

  function revoke(sessionId: string): void {
    setRevokeFailedId(null);
    revokeSession.mutate(sessionId, {
      onError: () => setRevokeFailedId(sessionId),
    });
  }

  function revokeAllOthers(): void {
    setRevokeOthersFailed(false);
    revokeOthers.mutate(undefined, {
      onError: () => setRevokeOthersFailed(true),
    });
  }

  return (
    <>
      <section className={styles.section} aria-labelledby={passwordTitleId}>
        <h2 id={passwordTitleId}>Password</h2>
        <p className={styles.note}>
          Changing your password signs you out on every other device.
        </p>
        <ChangePasswordForm
          pending={changePassword.isPending}
          onSubmit={submitPassword}
        />
      </section>
      <section className={styles.section} aria-labelledby={sessionsTitleId}>
        <div className={styles.sectionHeader}>
          <h2 id={sessionsTitleId}>Active sessions</h2>
          {otherSessions.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              disabled={revokeOthers.isPending}
              aria-busy={revokeOthers.isPending}
              onClick={revokeAllOthers}
            >
              Sign out all other sessions
            </Button>
          ) : null}
        </div>
        <p className={styles.note}>
          Devices and browsers where you are signed in. Sign out any you do not
          recognise and change your password.
        </p>
        {sessionsQuery.isPending ? (
          <p className={styles.status}>Loading sessions</p>
        ) : null}
        {sessionsQuery.isError ? (
          <p className={styles.alert} role="alert">
            Sessions could not be loaded.
          </p>
        ) : null}
        {revokeOthersFailed ? (
          <p className={styles.alert} role="alert">
            Other sessions could not be signed out.
          </p>
        ) : null}
        {sessionsQuery.data ? (
          <SessionList
            sessions={sessionsQuery.data}
            pendingId={
              revokeSession.isPending ? (revokeSession.variables ?? null) : null
            }
            failedId={revokeFailedId}
            onRevoke={revoke}
          />
        ) : null}
      </section>
      <section className={styles.section} aria-labelledby={activityTitleId}>
        <h2 id={activityTitleId}>Recent activity</h2>
        {activityQuery.isPending ? (
          <p className={styles.status}>Loading activity</p>
        ) : null}
        {activityQuery.isError ? (
          <p className={styles.alert} role="alert">
            Activity could not be loaded.
          </p>
        ) : null}
        {activityQuery.data ? (
          <ActivityList events={activityQuery.data} />
        ) : null}
      </section>
    </>
  );
}
