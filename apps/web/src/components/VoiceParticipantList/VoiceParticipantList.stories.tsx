import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { VoiceParticipantList } from './VoiceParticipantList';

const meta = {
  title: 'Components/VoiceParticipantList',
  component: VoiceParticipantList,
  args: {
    channelName: 'raid-voice',
    onDisconnect: fn(),
    onVolumeChange: fn(),
    participants: [
      {
        userId: 'rowan',
        displayName: 'Rowan Ash',
        avatarUrl: null,
        tier: 'administrator',
        speaking: true,
      },
      {
        userId: 'mina',
        displayName: 'Mina Cole',
        avatarUrl: null,
        tier: 'member',
        muted: true,
        volume: 60,
      },
    ],
  },
  decorators: [
    (Story) => (
      <div style={{ width: 260 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof VoiceParticipantList>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Speaking and muted are known only to people in the same call. */
export const InCall: Story = {};

export const FromOutside: Story = {
  args: {
    participants: [
      { userId: 'rowan', displayName: 'Rowan Ash', avatarUrl: null },
      { userId: 'mina', displayName: 'Mina Cole', avatarUrl: null },
    ],
  },
};

export const Moderator: Story = {
  args: {
    participants: [
      {
        userId: 'mina',
        displayName: 'Mina Cole-Featherstonehaugh the Third',
        avatarUrl: null,
        tier: 'member',
        muted: true,
        canDisconnect: true,
        volume: 100,
      },
    ],
  },
};
