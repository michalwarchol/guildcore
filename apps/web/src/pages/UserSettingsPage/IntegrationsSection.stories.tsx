import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { SteamIntegration } from '../../api/steam';
import { linkedSteam } from '../../components/SteamIntegrationCard/steam-integration-fixtures';
import {
  IntegrationsSection,
  type IntegrationsSectionProps,
} from './IntegrationsSection';
import { integrationsProps } from './user-settings-fixtures';

function InteractiveSection(
  props: IntegrationsSectionProps,
): React.JSX.Element {
  const [data, setData] = useState<SteamIntegration | undefined>(
    props.steam.data,
  );
  return (
    <div style={{ width: 640 }}>
      <IntegrationsSection
        {...props}
        steam={{ ...props.steam, data }}
        onShowOnProfileChange={(showOnProfile) =>
          setData((current) =>
            current?.linked ? { ...current, showOnProfile } : current,
          )
        }
        onDisconnect={async () => setData({ linked: false })}
      />
    </div>
  );
}

const meta = {
  title: 'Pages/UserSettingsPage/IntegrationsSection',
  component: IntegrationsSection,
  args: integrationsProps,
  render: (args) => <InteractiveSection {...args} />,
} satisfies Meta<typeof IntegrationsSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unlinked: Story = {};

/** Toggle visibility, or disconnect with any password. */
export const Linked: Story = {
  args: { steam: { data: linkedSteam, loading: false, failed: false } },
};

export const LinkedPrivateProfile: Story = {
  args: {
    steam: {
      data: { ...linkedSteam, visibility: 'private' },
      loading: false,
      failed: false,
    },
  },
};

export const WithNotice: Story = {
  args: {
    notice: {
      message: 'Steam could not be connected. Try again.',
      variant: 'danger',
    },
  },
};

export const Loading: Story = {
  args: { steam: { data: undefined, loading: true, failed: false } },
};

export const LoadError: Story = {
  args: { steam: { data: undefined, loading: false, failed: true } },
};
