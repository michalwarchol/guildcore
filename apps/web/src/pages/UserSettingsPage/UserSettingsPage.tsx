import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useCurrentUser } from '../../api/auth';
import { ApiError } from '../../api/errors';
import { Icon } from '../../components/Icons/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Icons } from '../../components/Icons/Icons';
import { routes } from '../../routes';
import { AccountTab } from './AccountTab';
import { AppearanceTab } from './AppearanceTab';
import { ProfileTab } from './ProfileTab';
import { SecurityTab } from './SecurityTab';
import { VoiceTab } from './VoiceTab';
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
  { id: 'account', label: 'Account', icon: Icons.Settings },
  { id: 'voice', label: 'Voice', icon: Icons.Microphone },
  { id: 'appearance', label: 'Appearance', icon: Icons.Palette },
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
          {user && activeTab === 'account' ? <AccountTab user={user} /> : null}
          {user && activeTab === 'voice' ? <VoiceTab /> : null}
          {user && activeTab === 'appearance' ? <AppearanceTab /> : null}
        </main>
      </div>
    </div>
  );
}
