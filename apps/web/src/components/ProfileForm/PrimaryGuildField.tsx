import { useId } from 'react';
import type { Guild } from '../../api/guilds';
import { Avatar } from '../Avatar/Avatar';
import { PreferenceField } from '../PreferenceField/PreferenceField';
import { Select, type SelectOption } from '../Select/Select';

type PrimaryGuildFieldProps = {
  /** Undefined until loaded. */
  guilds: Guild[] | undefined;
  failed: boolean;
  value: string | null;
  disabled: boolean;
  onChange: (guildId: string) => void;
};

/** Chooses the guild that opens by default. */
export function PrimaryGuildField({
  guilds,
  failed,
  value,
  disabled,
  onChange,
}: PrimaryGuildFieldProps): React.JSX.Element {
  const id = useId();
  const options: SelectOption[] = (guilds ?? []).map((guild) => ({
    value: guild.id,
    label: guild.name,
    icon: <Avatar name={guild.name} src={guild.iconUrl} size="sm" decorative />,
  }));
  const hasGuilds = options.length > 0;
  // The stored guild can be one the user has just lost.
  const known = options.some((option) => option.value === value);
  if (!known) {
    options.unshift({ value: '', label: placeholder(guilds, failed) });
  }

  return (
    <PreferenceField
      label="Primary guild"
      description={
        guilds && !hasGuilds
          ? 'Join or create a guild to choose one.'
          : 'The guild that opens when you start Guildcore.'
      }
    >
      <Select
        id={id}
        label="Primary guild"
        options={options}
        value={known && value ? value : ''}
        disabled={disabled || !hasGuilds}
        onChange={(guildId) => {
          if (guildId) {
            onChange(guildId);
          }
        }}
      />
    </PreferenceField>
  );
}

function placeholder(guilds: Guild[] | undefined, failed: boolean): string {
  if (!guilds) {
    return failed ? 'Could not be loaded' : 'Loading guilds';
  }
  return guilds.length === 0 ? 'No guilds yet' : 'Not set';
}
