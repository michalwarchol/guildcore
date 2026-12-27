import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { activityQueryKey } from '../../api/sessions';
import {
  STEAM_LINK_OUTCOMES,
  readSteamOutcome,
  steamIntegrationQueryKey,
  steamOutcomeParam,
  useStartSteamLink,
  useUnlinkSteam,
  useUpdateSteamSettings,
  type SteamLinkOutcome,
} from '../../api/steam';
import { desktopBridge } from '../../desktop';
import type {
  IntegrationNotice,
  IntegrationsSectionProps,
} from './IntegrationsSection';

const OUTCOME_NOTICES: Record<SteamLinkOutcome, IntegrationNotice> = {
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

type SteamActions = Omit<IntegrationsSectionProps, 'steam'>;

/** Steam changes, and the outcome of linking, which arrives in the address. */
export function useSteamActions(): SteamActions {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const startLink = useStartSteamLink();
  const updateSettings = useUpdateSteamSettings();
  const unlink = useUnlinkSteam();
  const [notice, setNotice] = useState<IntegrationNotice | null>(null);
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

  const desktop = desktopBridge() !== undefined;

  return {
    notice,
    connecting: !desktop && (startLink.isPending || startLink.isSuccess),
    waitingForBrowser: desktop && startLink.isPending,
    savingVisibility: updateSettings.isPending,
    disconnecting: unlink.isPending,
    onDismissNotice: dismissNotice,
    onConnect: () => {
      setNotice(null);
      startLink.mutate(undefined, {
        onSuccess: (result) => {
          if (result && result !== 'superseded') {
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.set(steamOutcomeParam, result);
                return next;
              },
              { replace: true },
            );
          }
        },
        onError: () =>
          setNotice({
            message: 'Steam could not be opened. Try again.',
            variant: 'danger',
          }),
      });
    },
    onShowOnProfileChange: (show) => {
      updateSettings.mutate(show, {
        onError: () =>
          setNotice({
            message: 'Your Steam visibility could not be saved.',
            variant: 'danger',
          }),
      });
    },
    onDisconnect: async (currentPassword) => {
      await unlink.mutateAsync(currentPassword);
      setNotice({ message: 'Steam disconnected.', variant: 'info' });
    },
  };
}
