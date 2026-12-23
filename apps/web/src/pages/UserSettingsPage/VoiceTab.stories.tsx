import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import type { MicrophoneSettingsProps } from './MicrophoneSettings';
import { settingsTabDecorator } from './settings-tab-decorator';
import { VoiceTab, type VoiceTabProps } from './VoiceTab';

const microphone: MicrophoneSettingsProps = {
  choice: null,
  microphones: [
    { deviceId: 'headset', label: 'Headset' },
    { deviceId: 'webcam', label: 'Webcam' },
  ],
  allowed: true,
  problem: null,
  testStatus: 'idle',
  testSeconds: 0,
  inCall: false,
  onChoose: fn(),
  onAllow: fn(),
  onStartTest: fn(),
  onFinishTest: fn(),
  onReplayTest: fn(),
};

function InteractiveTab(props: VoiceTabProps): React.JSX.Element {
  const [data, setData] = useState(props.settings.data);
  const [choice, setChoice] = useState(props.microphone.choice);
  return (
    <VoiceTab
      {...props}
      settings={{ ...props.settings, data }}
      microphone={{ ...props.microphone, choice, onChoose: setChoice }}
      onChange={setData}
    />
  );
}

const meta = {
  title: 'Pages/UserSettingsPage/VoiceTab',
  component: VoiceTab,
  args: {
    settings: {
      data: { inputMode: 'voice_activity', voiceKey: null },
      loading: false,
      failed: false,
    },
    saveFailed: false,
    microphone,
    onChange: fn(),
  },
  decorators: [settingsTabDecorator],
  render: (args) => <InteractiveTab {...args} />,
} satisfies Meta<typeof VoiceTab>;

export default meta;

type Story = StoryObj<typeof meta>;

export const VoiceActivity: Story = {};

export const PushToTalk: Story = {
  args: {
    settings: {
      data: { inputMode: 'push_to_talk', voiceKey: 'KeyV' },
      loading: false,
      failed: false,
    },
  },
};

export const PushToTalkWithoutKey: Story = {
  args: {
    settings: {
      data: { inputMode: 'push_to_talk', voiceKey: null },
      loading: false,
      failed: false,
    },
  },
};

export const MicrophoneNotAllowed: Story = {
  args: { microphone: { ...microphone, microphones: [], allowed: false } },
};

export const MicrophoneBlocked: Story = {
  args: {
    microphone: {
      ...microphone,
      microphones: [],
      allowed: false,
      problem: 'blocked',
    },
  },
};

export const TestingDuringCall: Story = {
  args: {
    microphone: {
      ...microphone,
      testStatus: 'recording',
      testSeconds: 7,
      inCall: true,
    },
  },
};

export const SaveError: Story = { args: { saveFailed: true } };

export const Loading: Story = {
  args: { settings: { data: undefined, loading: true, failed: false } },
};

export const LoadError: Story = {
  args: { settings: { data: undefined, loading: false, failed: true } },
};
