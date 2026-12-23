import { useId } from 'react';
import type {
  Microphone,
  MicrophoneChoice,
} from '../../voice/microphone-choice';
import { Button } from '../Button/Button';
import { Select } from '../Select/Select';
import styles from './MicrophoneSelect.module.scss';

type MicrophoneSelectProps = {
  value: MicrophoneChoice;
  /** What the browser lists; empty until access is allowed. */
  microphones: readonly Microphone[];
  allowed: boolean;
  disabled?: boolean;
  onChange: (choice: MicrophoneChoice) => void;
  onAllow: () => void;
};

export function MicrophoneSelect({
  value,
  microphones,
  allowed,
  disabled = false,
  onChange,
  onAllow,
}: MicrophoneSelectProps): React.JSX.Element {
  const id = useId();
  const listed = microphones.some(
    (microphone) => microphone.deviceId === value?.deviceId,
  );
  const choices = value && !listed ? [value, ...microphones] : microphones;
  const missing = allowed && value !== null && !listed;

  return (
    <div className={styles.field}>
      <div className={styles.text}>
        <span className={styles.label}>Microphone</span>
        <span className={styles.note}>
          {missing
            ? 'This microphone is not connected, so the default one is used.'
            : allowed
              ? 'Saved in this browser only.'
              : 'Allow access to see your microphones.'}
        </span>
      </div>
      <div className={styles.controls}>
        <Select
          id={id}
          label="Microphone"
          options={[
            { value: '', label: 'Default' },
            ...choices.map(({ deviceId, label }) => ({
              value: deviceId,
              label,
            })),
          ]}
          value={value?.deviceId ?? ''}
          disabled={disabled}
          onChange={(deviceId) =>
            onChange(
              choices.find((choice) => choice.deviceId === deviceId) ?? null,
            )
          }
        />
        {allowed ? null : (
          <Button variant="outline" disabled={disabled} onClick={onAllow}>
            Allow microphone
          </Button>
        )}
      </div>
    </div>
  );
}
