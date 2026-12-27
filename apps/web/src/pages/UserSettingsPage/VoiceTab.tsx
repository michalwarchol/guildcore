import { useEffect, useState } from 'react';
import { KeyBindingInput } from '../../components/KeyBindingInput/KeyBindingInput';
import { LoadingIndicator } from '../../components/LoadingIndicator/LoadingIndicator';
import { PreferenceField } from '../../components/PreferenceField/PreferenceField';
import {
  RadioGroup,
  type RadioOption,
} from '../../components/RadioGroup/RadioGroup';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { desktopBridge, type DesktopBridge } from '../../desktop';
import type { VoiceInputMode, VoiceSettings } from '../../voice/voice-settings';
import {
  MicrophoneSettings,
  type MicrophoneSettingsProps,
} from './MicrophoneSettings';
import styles from './UserSettingsPage.module.scss';
import type { Loadable } from './UserSettingsPage.types';

const inputModes: Array<RadioOption<VoiceInputMode>> = [
  {
    value: 'voice_activity',
    label: 'Voice activity',
    description: 'Your microphone is on during a call unless you mute it.',
  },
  {
    value: 'push_to_talk',
    label: 'Push-to-talk',
    description: 'Your microphone is on only while you hold a key.',
  },
];

export type VoiceTabProps = {
  settings: Loadable<VoiceSettings>;
  saveFailed: boolean;
  microphone: MicrophoneSettingsProps;
  onChange: (settings: VoiceSettings) => void;
};

export function VoiceTab({
  settings,
  saveFailed,
  microphone,
  onChange,
}: VoiceTabProps): React.JSX.Element {
  return (
    <SettingsSection title="Voice">
      <MicrophoneSettings {...microphone} />
      {settings.data ? (
        <VoiceFields settings={settings.data} onChange={onChange} />
      ) : settings.failed ? (
        <p className={styles.alert} role="alert">
          Voice settings could not be loaded.
        </p>
      ) : (
        <p className={styles.status}>
          <LoadingIndicator label="Loading voice settings" />
        </p>
      )}
      {saveFailed ? (
        <p className={styles.alert} role="alert">
          Voice settings could not be saved. Try again.
        </p>
      ) : null}
    </SettingsSection>
  );
}

/** True once the desktop app says it cannot follow the key in other apps. */
function useOnlyInApp(code: string | null): boolean {
  const [unknownKey, setUnknownKey] = useState<string | null>(null);

  useEffect(() => {
    const desktop = desktopBridge();
    if (!desktop || !code) {
      return;
    }
    let current = true;
    desktop.canWatchKey(code).then(
      (known) => {
        if (current) {
          setUnknownKey(known ? null : code);
        }
      },
      (error: unknown) => console.error('Could not check the key', error),
    );
    return () => {
      current = false;
    };
  }, [code]);

  return code !== null && unknownKey === code;
}

function keyDescription(
  reach: DesktopBridge['keyReach'] | undefined,
  onlyInApp: boolean,
): string {
  if (onlyInApp) {
    return 'This key works only while Guildcore is focused. To talk from other apps, choose another one, such as F8.';
  }
  switch (reach) {
    case 'everywhere':
      return 'Works in other apps too, also while you type.';
    case 'with-permission':
      return 'Works in other apps too, once Guildcore is allowed under Accessibility in the macOS privacy settings. Join voice again after allowing it.';
    case 'x11-apps':
      return 'Works while Guildcore is focused, and in some other apps. Wayland hides keys from the rest.';
    default:
      return 'Works while Guildcore is focused, also while you type.';
  }
}

type VoiceFieldsProps = {
  settings: VoiceSettings;
  onChange: (settings: VoiceSettings) => void;
};

function VoiceFields({
  settings,
  onChange,
}: VoiceFieldsProps): React.JSX.Element {
  const onlyInApp = useOnlyInApp(settings.voiceKey);
  return (
    <>
      <RadioGroup
        legend="Input mode"
        options={inputModes}
        value={settings.inputMode}
        onChange={(inputMode) => onChange({ ...settings, inputMode })}
      />
      {settings.inputMode === 'push_to_talk' ? (
        <PreferenceField
          label="Push-to-talk key"
          description={
            settings.voiceKey
              ? keyDescription(desktopBridge()?.keyReach, onlyInApp)
              : 'Set a key to talk. Until then, others cannot hear you.'
          }
        >
          <KeyBindingInput
            label="Push-to-talk key"
            value={settings.voiceKey}
            onChange={(voiceKey) => onChange({ ...settings, voiceKey })}
          />
        </PreferenceField>
      ) : null}
    </>
  );
}
