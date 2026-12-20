import { useCallback, useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { activityQueryKey } from '../../api/sessions';
import {
  STEAM_LINK_OUTCOMES,
  readSteamOutcome,
  steamIntegrationQueryKey,
  steamOutcomeParam,
  useStartSteamLink,
  useSteamIntegration,
  useUnlinkSteam,
  useUpdateSteamSettings,
  type SteamLinkOutcome,
} from '../../api/steam';
import { Alert, type AlertVariant } from '../../components/Alert/Alert';
import { SteamIntegrationCard } from '../../components/SteamIntegrationCard/SteamIntegrationCard';
import { UnlinkSteamDialog } from '../../components/UnlinkSteamDialog/UnlinkSteamDialog';
import styles from './UserSettingsPage.module.scss';

type Notice = { message: string; variant: AlertVariant };

const OUTCOME_NOTICES: Record<SteamLinkOutcome, Notice> = {
  linked: { message: 'Steam connected.', variant: 'info' },
  already_linked: {
    message:
      'This Steam account is already connected to another Guildcore account.',
    variant: 'danger',
  },
  failed: {
    message: 'Steam could not be connected. Try again.',
    variant: 'danger',
  },
  cancelled: { message: 'Connecting Steam was cancelled.', variant: 'info' },
};

export function IntegrationsSection(): React.JSX.Element {
  const titleId = useId();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const integrationQuery = useSteamIntegration();
  const startLink = useStartSteamLink();
  const updateSettings = useUpdateSteamSettings();
  const unlink = useUnlinkSteam();
  const [unlinking, setUnlinking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const outcome = readSteamOutcome(
    searchParams.get(steamOutcomeParam),
    STEAM_LINK_OUTCOMES,
  );

  useEffect(() => {
    if (!outcome) {
      return;
    }
    setNotice(OUTCOME_NOTICES[outcome]);
    if (outcome === 'linked') {
      void queryClient.invalidateQueries({
        queryKey: steamIntegrationQueryKey,
      });
      void queryClient.invalidateQueries({ queryKey: activityQueryKey });
    }
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(steamOutcomeParam);
        return next;
      },
      { replace: true },
    );
  }, [outcome, queryClient, setSearchParams]);

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <h2 id={titleId}>Integrations</h2>
      <p className={styles.note}>
        Connect accounts from other services. Guildcore is not affiliated with
        them.
      </p>
      {notice ? (
        <Alert
          message={notice.message}
          variant={notice.variant}
          onDismiss={dismissNotice}
        />
      ) : null}
      <SteamIntegrationCard
        integration={integrationQuery.data}
        loadError={integrationQuery.isError}
        connecting={startLink.isPending || startLink.isSuccess}
        savingVisibility={updateSettings.isPending}
        onConnect={() => {
          setNotice(null);
          startLink.mutate(undefined, {
            onError: () =>
              setNotice({
                message: 'Steam could not be opened. Try again.',
                variant: 'danger',
              }),
          });
        }}
        onShowOnProfileChange={(show) => {
          updateSettings.mutate(show, {
            onError: () =>
              setNotice({
                message: 'Your Steam visibility could not be saved.',
                variant: 'danger',
              }),
          });
        }}
        onDisconnect={() => setUnlinking(true)}
      />
      <UnlinkSteamDialog
        open={unlinking}
        pending={unlink.isPending}
        onClose={() => setUnlinking(false)}
        onConfirm={async (currentPassword) => {
          await unlink.mutateAsync(currentPassword);
          setUnlinking(false);
          setNotice({ message: 'Steam disconnected.', variant: 'info' });
        }}
      />
    </section>
  );
}
