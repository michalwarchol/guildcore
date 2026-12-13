import { useEffect, useId } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  useChangePassword,
  useCurrentUser,
  type ChangePasswordInput,
  type UserProfile,
} from '../../api/auth';
import { ApiError } from '../../api/errors';
import { useUpdateProfile } from '../../api/users';
import { Avatar } from '../../components/Avatar/Avatar';
import { ChangePasswordForm } from '../../components/ChangePasswordForm/ChangePasswordForm';
import { Icon } from '../../components/Icons/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Icons } from '../../components/Icons/Icons';
import {
  ProfileForm,
  type ProfileSubmit,
} from '../../components/ProfileForm/ProfileForm';
import { routes } from '../../routes';
import styles from './UserSettingsPage.module.scss';

export const settingsTabParam = 'tab';

type SettingsTab = {
  id: string;
  label: string;
  icon: Icons;
};

const tabs = [
  { id: 'profile', label: 'Profile', icon: Icons.User },
  { id: 'security', label: 'Security', icon: Icons.Lock },
] as const satisfies readonly SettingsTab[];

type SettingsTabId = (typeof tabs)[number]['id'];

function readTab(value: string | null): SettingsTabId {
  return tabs.find((tab) => tab.id === value)?.id ?? 'profile';
}

export function UserSettingsPage(): React.JSX.Element {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = readTab(searchParams.get(settingsTabParam));
  const userQuery = useCurrentUser();
  const unauthorized =
    userQuery.error instanceof ApiError && userQuery.error.status === 401;

  useEffect(() => {
    if (unauthorized) {
      void navigate(routes.login, { replace: true });
    }
  }, [navigate, unauthorized]);

  const user = userQuery.data;

  function selectTab(id: SettingsTabId): void {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set(settingsTabParam, id);
        return next;
      },
      { replace: true },
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <IconButton
          icon={Icons.ArrowLeft}
          variant="outline"
          aria-label="Back"
          onClick={() => {
            void navigate(routes.app);
          }}
        />
        <h1>User settings</h1>
      </header>
      <div className={styles.layout}>
        <nav className={styles.nav} aria-label="Settings sections">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={styles.navItem}
              aria-current={tab.id === activeTab ? 'page' : undefined}
              onClick={() => selectTab(tab.id)}
            >
              <Icon name={tab.icon} />
              {tab.label}
            </button>
          ))}
        </nav>
        <main className={styles.body}>
          {userQuery.isPending ? (
            <p className={styles.status}>Loading settings</p>
          ) : null}
          {userQuery.isError && !unauthorized ? (
            <p className={styles.alert} role="alert">
              Settings could not be loaded.
            </p>
          ) : null}
          {user && activeTab === 'profile' ? <ProfileTab user={user} /> : null}
          {user && activeTab === 'security' ? <SecurityTab /> : null}
        </main>
      </div>
    </div>
  );
}

function ProfileTab({ user }: { user: UserProfile }): React.JSX.Element {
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

function SecurityTab(): React.JSX.Element {
  const passwordTitleId = useId();
  const changePassword = useChangePassword();

  async function submitPassword(values: ChangePasswordInput): Promise<void> {
    await changePassword.mutateAsync(values);
  }

  return (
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
  );
}
