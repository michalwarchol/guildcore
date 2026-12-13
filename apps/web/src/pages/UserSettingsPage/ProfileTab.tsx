import { useId } from 'react';
import type { UserProfile } from '../../api/auth';
import { useUpdateProfile } from '../../api/users';
import { Avatar } from '../../components/Avatar/Avatar';
import {
  ProfileForm,
  type ProfileSubmit,
} from '../../components/ProfileForm/ProfileForm';
import styles from './UserSettingsPage.module.scss';

export function ProfileTab({ user }: { user: UserProfile }): React.JSX.Element {
  const profileTitleId = useId();
  const accountTitleId = useId();
  const updateProfile = useUpdateProfile();

  async function saveProfile(values: ProfileSubmit): Promise<void> {
    await updateProfile.mutateAsync(values);
  }

  return (
    <>
      <section className={styles.section} aria-labelledby={profileTitleId}>
        <h2 id={profileTitleId}>Profile</h2>
        <div className={styles.identity}>
          <Avatar
            name={user.displayName}
            src={user.avatarUrl}
            size="lg"
            decorative
          />
          <div className={styles.identityText}>
            <span className={styles.identityName}>{user.displayName}</span>
            <span className={styles.identityHandle}>@{user.username}</span>
          </div>
        </div>
        <ProfileForm
          displayName={user.displayName}
          avatarUrl={user.avatarUrl}
          pending={updateProfile.isPending}
          onSubmit={saveProfile}
        />
      </section>
      <section className={styles.section} aria-labelledby={accountTitleId}>
        <h2 id={accountTitleId}>Account</h2>
        <dl className={styles.details}>
          <div>
            <dt>Username</dt>
            <dd>{user.username}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{user.email}</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
