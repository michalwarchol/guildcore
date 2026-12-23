import { useId, useState } from 'react';
import { Button } from '../../components/Button/Button';
import { formatMessageTime } from '../../components/MessageRow/format-message-time';
import { PreferenceField } from '../../components/PreferenceField/PreferenceField';
import { Select, type SelectOption } from '../../components/Select/Select';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import {
  defaultPreferences,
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

export type AppearanceTabProps = {
  preferences: Preferences;
  onChange: (change: Partial<Preferences>) => void;
  onReset: () => void;
};

export function AppearanceTab({
  preferences,
  onChange,
  onReset,
}: AppearanceTabProps): React.JSX.Element {
  const id = useId();
  const [sampleTime] = useState(() => new Date().toISOString());
  const isDefault = (
    Object.keys(defaultPreferences) as Array<keyof Preferences>
  ).every((key) => preferences[key] === defaultPreferences[key]);

  function choose<K extends keyof Preferences>(
    key: K,
    options: ReadonlyArray<{ value: Preferences[K] }>,
    value: string,
  ): void {
    const match = options.find((option) => option.value === value);
    if (match) {
      const change: Partial<Preferences> = {};
      change[key] = match.value;
      onChange(change);
    }
  }

  return (
    <SettingsSection title="Appearance">
      <p className={styles.note}>
        These settings are saved on this device only.
      </p>
      <PreferenceField
        label="Time format"
        description={`Times look like: ${formatMessageTime(sampleTime)}`}
      >
        <Select
          id={`${id}-time-format`}
          label="Time format"
          options={timeFormatOptions}
          value={preferences.timeFormat}
          onChange={(value) => choose('timeFormat', timeFormatOptions, value)}
        />
      </PreferenceField>
      <PreferenceField
        label="Message density"
        description="Compact fits more messages on screen."
      >
        <Select
          id={`${id}-density`}
          label="Message density"
          options={densityOptions}
          value={preferences.density}
          onChange={(value) => choose('density', densityOptions, value)}
        />
      </PreferenceField>
      <PreferenceField
        label="Motion"
        description="Reduce motion turns off animations and transitions."
      >
        <Select
          id={`${id}-motion`}
          label="Motion"
          options={motionOptions}
          value={preferences.motion}
          onChange={(value) => choose('motion', motionOptions, value)}
        />
      </PreferenceField>
      <div className={styles.actions}>
        <Button variant="outline" disabled={isDefault} onClick={onReset}>
          Reset to defaults
        </Button>
      </div>
    </SettingsSection>
  );
}
