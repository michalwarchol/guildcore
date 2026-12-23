import { useId } from 'react';
import {
  useSaveVoiceSettings,
  useVoiceSettings,
} from '../../api/voice-settings';
import { KeyBindingInput } from '../../components/KeyBindingInput/KeyBindingInput';
import {
  RadioGroup,
  type RadioOption,
} from '../../components/RadioGroup/RadioGroup';
import type { VoiceInputMode, VoiceSettings } from '../../voice/voice-settings';
import { MicrophoneSettings } from './MicrophoneSettings';
import styles from './UserSettingsPage.module.scss';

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

export function VoiceTab(): React.JSX.Element {
  const titleId = useId();
  const settingsQuery = useVoiceSettings();
  const save = useSaveVoiceSettings();
  const settings = settingsQuery.data;

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <h2 id={titleId}>Voice</h2>
      <MicrophoneSettings />
      {settings ? (
        <VoiceFields settings={settings} onChange={save.mutate} />
      ) : settingsQuery.isError ? (
        <p className={styles.alert} role="alert">
          Voice settings could not be loaded.
        </p>
      ) : (
        <p className={styles.status}>Loading voice settings</p>
      )}
      {save.isError ? (
        <p className={styles.alert} role="alert">
          Voice settings could not be saved. Try again.
        </p>
      ) : null}
    </section>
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
        <div className={styles.preference}>
          <div className={styles.preferenceText}>
            <span className={styles.preferenceLabel}>Push-to-talk key</span>
            <span className={styles.note}>
              {settings.voiceKey
                ? 'Works while Guildcore is focused, also while you type.'
                : 'Set a key to talk. Until then, others cannot hear you.'}
            </span>
          </div>
          <KeyBindingInput
            label="Push-to-talk key"
            value={settings.voiceKey}
            onChange={(voiceKey) => onChange({ ...settings, voiceKey })}
          />
        </div>
      ) : null}
    </>
  );
}
