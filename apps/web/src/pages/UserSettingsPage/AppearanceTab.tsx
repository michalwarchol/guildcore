import { useId, useState } from 'react';
import { Button } from '../../components/Button/Button';
import { formatMessageTime } from '../../components/MessageRow/format-message-time';
import { Select, type SelectOption } from '../../components/Select/Select';
import {
  defaultPreferences,
  setPreferences,
  usePreferences,
  type Density,
  type MotionMode,
  type Preferences,
  type TimeFormat,
} from '../../preferences/preferences';
import styles from './UserSettingsPage.module.scss';

const timeFormatOptions: Array<SelectOption & { value: TimeFormat }> = [
  { value: 'system', label: 'Follow system' },
  { value: '12h', label: '12-hour (8:05 PM)' },
  { value: '24h', label: '24-hour (20:05)' },
];

const densityOptions: Array<SelectOption & { value: Density }> = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'compact', label: 'Compact' },
];

const motionOptions: Array<SelectOption & { value: MotionMode }> = [
  { value: 'system', label: 'Follow system' },
  { value: 'reduce', label: 'Reduce motion' },
  { value: 'full', label: 'Allow motion' },
];

function update<K extends keyof Preferences>(
  key: K,
  options: ReadonlyArray<{ value: Preferences[K] }>,
  value: string,
): void {
  const match = options.find((option) => option.value === value);
  if (match) {
    const change: Partial<Preferences> = {};
    change[key] = match.value;
    setPreferences(change);
  }
}

type PreferenceFieldProps = {
  label: string;
  description: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
};

function PreferenceField({
  label,
  description,
  options,
  value,
  onChange,
}: PreferenceFieldProps): React.JSX.Element {
  const id = useId();
  return (
    <div className={styles.preference}>
      <div className={styles.preferenceText}>
        <span className={styles.preferenceLabel}>{label}</span>
        <span className={styles.note}>{description}</span>
      </div>
      <Select
        id={id}
        label={label}
        options={options}
        value={value}
        onChange={onChange}
      />
    </div>
  );
}

export function AppearanceTab(): React.JSX.Element {
  const titleId = useId();
  const preferences = usePreferences();
  const [sampleTime] = useState(() => new Date().toISOString());
  const isDefault = (
    Object.keys(defaultPreferences) as Array<keyof Preferences>
  ).every((key) => preferences[key] === defaultPreferences[key]);

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <h2 id={titleId}>Appearance</h2>
      <p className={styles.note}>
        These settings are saved on this device only.
      </p>
      <PreferenceField
        label="Time format"
        description={`Times look like: ${formatMessageTime(sampleTime)}`}
        options={timeFormatOptions}
        value={preferences.timeFormat}
        onChange={(value) => update('timeFormat', timeFormatOptions, value)}
      />
      <PreferenceField
        label="Message density"
        description="Compact fits more messages on screen."
        options={densityOptions}
        value={preferences.density}
        onChange={(value) => update('density', densityOptions, value)}
      />
      <PreferenceField
        label="Motion"
        description="Reduce motion turns off animations and transitions."
        options={motionOptions}
        value={preferences.motion}
        onChange={(value) => update('motion', motionOptions, value)}
      />
      <div>
        <Button
          variant="outline"
          disabled={isDefault}
          onClick={() => setPreferences(defaultPreferences)}
        >
          Reset to defaults
        </Button>
      </div>
    </section>
  );
}
