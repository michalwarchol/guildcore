import { useState } from 'react';
import type { SteamIntegration } from '../../api/steam';
import { Alert, type AlertVariant } from '../../components/Alert/Alert';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { SteamIntegrationCard } from '../../components/SteamIntegrationCard/SteamIntegrationCard';
import { UnlinkSteamDialog } from '../../components/UnlinkSteamDialog/UnlinkSteamDialog';
import styles from './UserSettingsPage.module.scss';
import type { Loadable } from './UserSettingsPage.types';

export type IntegrationNotice = { message: string; variant: AlertVariant };

export type IntegrationsSectionProps = {
  steam: Loadable<SteamIntegration>;
  notice: IntegrationNotice | null;
  connecting: boolean;
  /** Steam is open in the system browser, next to the desktop app. */
  waitingForBrowser: boolean;
  savingVisibility: boolean;
  disconnecting: boolean;
  /** Keep it stable, or the notice starts its timer again. */
  onDismissNotice: () => void;
  onConnect: () => void;
  onShowOnProfileChange: (show: boolean) => void;
  /** Disconnects with the password; rejects with the API error. */
  onDisconnect: (currentPassword: string) => Promise<void>;
};

export function IntegrationsSection({
  steam,
  notice,
  connecting,
  waitingForBrowser,
  savingVisibility,
  disconnecting,
  onDismissNotice,
  onConnect,
  onShowOnProfileChange,
  onDisconnect,
}: IntegrationsSectionProps): React.JSX.Element {
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  return (
    <SettingsSection title="Integrations">
      <p className={styles.note}>
        Connect accounts from other services. Guildcore is not affiliated with
        them.
      </p>
      {notice ? (
        <Alert
          message={notice.message}
          variant={notice.variant}
          onDismiss={onDismissNotice}
        />
      ) : null}
      <SteamIntegrationCard
        integration={steam.data}
        loadError={steam.failed}
        connecting={connecting}
        waitingForBrowser={waitingForBrowser}
        savingVisibility={savingVisibility}
        onConnect={onConnect}
        onShowOnProfileChange={onShowOnProfileChange}
        onDisconnect={() => setConfirmingDisconnect(true)}
      />
      <UnlinkSteamDialog
        open={confirmingDisconnect}
        pending={disconnecting}
        onClose={() => setConfirmingDisconnect(false)}
        onConfirm={async (currentPassword) => {
          await onDisconnect(currentPassword);
          setConfirmingDisconnect(false);
        }}
      />
    </SettingsSection>
  );
}
