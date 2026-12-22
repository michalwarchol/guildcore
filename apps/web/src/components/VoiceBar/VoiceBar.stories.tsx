import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { defaultVoiceSettings } from '../../voice/voice-settings';
import { VoiceBar } from './VoiceBar';

const meta = {
  title: 'Components/VoiceBar',
  component: VoiceBar,
  args: {
    channelName: 'raid-voice',
    status: 'connected',
    canSpeak: true,
    muted: false,
    deafened: false,
    soundBlocked: false,
    settings: defaultVoiceSettings,
    onToggleMute: fn(),
    onToggleDeafen: fn(),
    onEnableSound: fn(),
    onLeave: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 260 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof VoiceBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Connected: Story = {};

export const Connecting: Story = { args: { status: 'connecting' } };

export const Muted: Story = { args: { muted: true } };

export const Deafened: Story = { args: { muted: true, deafened: true } };

export const ListenOnly: Story = { args: { canSpeak: false } };

export const PushToTalk: Story = {
  args: { settings: { inputMode: 'push_to_talk', voiceKey: 'KeyV' } },
};

export const PushToTalkWithoutKey: Story = {
  args: { settings: { inputMode: 'push_to_talk', voiceKey: null } },
};

export const SoundBlocked: Story = { args: { soundBlocked: true } };
