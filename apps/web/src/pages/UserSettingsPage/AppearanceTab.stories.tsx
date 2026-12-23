import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import { defaultPreferences } from '../../preferences/preferences';
import { AppearanceTab, type AppearanceTabProps } from './AppearanceTab';
import { settingsTabDecorator } from './settings-tab-decorator';

/**
 * Keeps changes in the story, so they do not restyle the rest of Storybook.
 * The sample time follows the stored preferences and stays as it is.
 */
function InteractiveTab(props: AppearanceTabProps): React.JSX.Element {
  const [preferences, setPreferences] = useState(props.preferences);
  return (
    <AppearanceTab
      preferences={preferences}
      onChange={(change) =>
        setPreferences((current) => ({ ...current, ...change }))
      }
      onReset={() => setPreferences(defaultPreferences)}
    />
  );
}

const meta = {
  title: 'Pages/UserSettingsPage/AppearanceTab',
  component: AppearanceTab,
  args: {
    preferences: defaultPreferences,
    onChange: fn(),
    onReset: fn(),
  },
  decorators: [settingsTabDecorator],
  render: (args) => <InteractiveTab {...args} />,
} satisfies Meta<typeof AppearanceTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Defaults: Story = {};

/** Reset to defaults is available. */
export const Customized: Story = {
  args: {
    preferences: { timeFormat: '24h', density: 'compact', motion: 'reduce' },
  },
};
