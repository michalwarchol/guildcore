import { KeyBindingInput } from '../../components/KeyBindingInput/KeyBindingInput';
import { LoadingIndicator } from '../../components/LoadingIndicator/LoadingIndicator';
import { PreferenceField } from '../../components/PreferenceField/PreferenceField';
import {
  RadioGroup,
  type RadioOption,
} from '../../components/RadioGroup/RadioGroup';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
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

type VoiceFieldsProps = {
  settings: VoiceSettings;
  onChange: (settings: VoiceSettings) => void;
};

function VoiceFields({
  settings,
  onChange,
}: VoiceFieldsProps): React.JSX.Element {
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
              ? 'Works while Guildcore is focused, also while you type.'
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
