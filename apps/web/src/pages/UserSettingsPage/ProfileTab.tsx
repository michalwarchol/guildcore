import type { UserProfile } from '../../api/auth';
import { Avatar } from '../../components/Avatar/Avatar';
import {
  ProfileForm,
  type ProfileSubmit,
} from '../../components/ProfileForm/ProfileForm';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import styles from './UserSettingsPage.module.scss';

export type ProfileTabProps = {
  user: UserProfile;
  saving: boolean;
  onSave: (values: ProfileSubmit) => Promise<void>;
};

export function ProfileTab({
  user,
  saving,
  onSave,
}: ProfileTabProps): React.JSX.Element {
  return (
    <SettingsSection title="Profile">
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
        pending={saving}
        onSubmit={onSave}
      />
    </SettingsSection>
  );
}
