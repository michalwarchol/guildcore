import { useId, type ReactNode } from 'react';
import type { UserProfile } from '../../api/auth';
import { IconButton } from '../../components/IconButton/IconButton';
import { Icons } from '../../components/Icons/Icons';
import { LoadingIndicator } from '../../components/LoadingIndicator/LoadingIndicator';
import { TabList } from '../../components/TabList/TabList';
import {
  tabElementId,
  tabPanelElementId,
} from '../../components/TabList/TabList.utils';
import { AccountTab, type AccountTabProps } from './AccountTab';
import { AppearanceTab, type AppearanceTabProps } from './AppearanceTab';
import { ProfileTab, type ProfileTabProps } from './ProfileTab';
import { SecurityTab, type SecurityTabProps } from './SecurityTab';
import styles from './UserSettingsPage.module.scss';
import { settingsTabs, type SettingsTabId } from './UserSettingsPage.utils';
import { VoiceTab, type VoiceTabProps } from './VoiceTab';

export type UserSettingsViewProps = {
  activeTab: SettingsTabId;
  /** Undefined until loaded; the tabs are empty without it. */
  user: UserProfile | undefined;
  loading: boolean;
  loadFailed: boolean;
  profile: Omit<ProfileTabProps, 'user'>;
  security: SecurityTabProps;
  account: Omit<AccountTabProps, 'user'>;
  voice: VoiceTabProps;
  appearance: AppearanceTabProps;
  onSelectTab: (id: SettingsTabId) => void;
  onBack: () => void;
};

/**
 * Renders the settings from props only. Every panel stays mounted and is
 * hidden while inactive, so a half-filled form survives a look at another tab.
 */
export function UserSettingsView({
  activeTab,
  user,
  loading,
  loadFailed,
  profile,
  security,
  account,
  voice,
  appearance,
  onSelectTab,
  onBack,
}: UserSettingsViewProps): React.JSX.Element {
  const idPrefix = useId();
  const panels: Record<SettingsTabId, ReactNode> | null = user
    ? {
        profile: <ProfileTab user={user} {...profile} />,
        security: <SecurityTab {...security} />,
        account: <AccountTab user={user} {...account} />,
        voice: <VoiceTab {...voice} />,
        appearance: <AppearanceTab {...appearance} />,
      }
    : null;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <IconButton
          icon={Icons.ArrowLeft}
          variant="outline"
          aria-label="Back"
          onClick={onBack}
        />
        <h1>User settings</h1>
      </header>
      <div className={styles.layout}>
        <TabList
          label="Settings sections"
          tabs={settingsTabs}
          activeId={activeTab}
          idPrefix={idPrefix}
          onSelect={onSelectTab}
        />
        <main className={styles.body}>
          {loading ? (
            <p className={styles.status}>
              <LoadingIndicator label="Loading settings" />
            </p>
          ) : null}
          {loadFailed ? (
            <p className={styles.alert} role="alert">
              Settings could not be loaded.
            </p>
          ) : null}
          {settingsTabs.map(({ id }) => (
            <div
              key={id}
              id={tabPanelElementId(idPrefix, id)}
              role="tabpanel"
              className={styles.panel}
              aria-labelledby={tabElementId(idPrefix, id)}
              tabIndex={panels ? 0 : undefined}
              hidden={id !== activeTab}
            >
              {panels?.[id]}
            </div>
          ))}
        </main>
      </div>
    </div>
  );
}
