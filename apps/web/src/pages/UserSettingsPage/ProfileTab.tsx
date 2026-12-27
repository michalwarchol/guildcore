import type { UserProfile } from '../../api/auth';
import type { Guild } from '../../api/guilds';
import { Avatar } from '../../components/Avatar/Avatar';
import {
  ProfileForm,
  type ProfileSubmit,
} from '../../components/ProfileForm/ProfileForm';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import styles from './UserSettingsPage.module.scss';
import type { Loadable } from './UserSettingsPage.types';

export type ProfileTabProps = {
  user: UserProfile;
  /** The guilds the user can choose as their primary one. */
  guilds: Loadable<Guild[]>;
  saving: boolean;
  onSave: (values: ProfileSubmit) => Promise<void>;
};

export function ProfileTab({
  user,
  guilds,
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
        primaryGuildId={user.primaryGuildId}
        guilds={guilds.data}
        guildsFailed={guilds.failed}
        pending={saving}
        onSubmit={onSave}
      />
    </SettingsSection>
  );
}
