import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useCurrentUser } from '../../api/auth';
import { ApiError } from '../../api/errors';
import { useGuilds } from '../../api/guilds';
import { useAuthActivity, useSessions } from '../../api/sessions';
import { useSteamIntegration } from '../../api/steam';
import { useUpdateProfile } from '../../api/users';
import {
  useSaveVoiceSettings,
  useVoiceSettings,
} from '../../api/voice-settings';
import {
  defaultPreferences,
  setPreferences,
  usePreferences,
} from '../../preferences/preferences';
import { routes } from '../../routes';
import { useAccountActions } from './use-account-actions';
import { useMicrophoneSettings } from './use-microphone-settings';
import { useSecurityActions } from './use-security-actions';
import { useSteamActions } from './use-steam-actions';
import {
  readTab,
  settingsTabParam,
  toLoadable,
  type SettingsTabId,
} from './UserSettingsPage.utils';
import { UserSettingsView } from './UserSettingsView';

/** Data and actions of every settings tab; `UserSettingsView` renders them. */
export function UserSettingsPage(): React.JSX.Element {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = readTab(searchParams.get(settingsTabParam));

  const userQuery = useCurrentUser();
  const sessionsQuery = useSessions();
  const activityQuery = useAuthActivity();
  const guildsQuery = useGuilds();
  const steamQuery = useSteamIntegration();
  const voiceQuery = useVoiceSettings();

  const updateProfile = useUpdateProfile();
  const saveVoice = useSaveVoiceSettings();
  const securityActions = useSecurityActions();
  const accountActions = useAccountActions();
  const steamActions = useSteamActions();
  const microphone = useMicrophoneSettings(activeTab === 'voice');
  const preferences = usePreferences();

  const user = userQuery.data;
  const unauthorized =
    userQuery.error instanceof ApiError && userQuery.error.status === 401;

  useEffect(() => {
    if (unauthorized) {
      void navigate(routes.login, { replace: true });
    }
  }, [navigate, unauthorized]);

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
    <UserSettingsView
      activeTab={activeTab}
      user={user}
      loading={userQuery.isPending}
      loadFailed={userQuery.isError && !unauthorized}
      profile={{
        guilds: toLoadable(guildsQuery),
        saving: updateProfile.isPending,
        onSave: async (values) => {
          await updateProfile.mutateAsync(values);
        },
      }}
      security={{
        ...securityActions,
        sessions: toLoadable(sessionsQuery),
        activity: toLoadable(activityQuery),
      }}
      account={{
        ...accountActions,
        ownedGuildNames: (guildsQuery.data ?? [])
          .filter((guild) => guild.ownerId === user?.id)
          .map((guild) => guild.name),
        guildsLoading: guildsQuery.isPending,
        integrations: { ...steamActions, steam: toLoadable(steamQuery) },
      }}
      voice={{
        settings: toLoadable(voiceQuery),
        saveFailed: saveVoice.isError,
        microphone,
        onChange: saveVoice.mutate,
      }}
      appearance={{
        preferences,
        onChange: setPreferences,
        onReset: () => setPreferences(defaultPreferences),
      }}
      onSelectTab={selectTab}
      onBack={() => {
        void navigate(routes.app);
      }}
    />
  );
}
