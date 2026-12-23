import type { Meta, StoryObj } from '@storybook/react-vite';
import { MicrophoneTest } from './MicrophoneTest';

const meta = {
  title: 'Components/MicrophoneTest',
  component: MicrophoneTest,
  args: {
    status: 'idle',
    seconds: 0,
    inCall: false,
    onStart: () => undefined,
    onFinish: () => undefined,
    onReplay: () => undefined,
  },
} satisfies Meta<typeof MicrophoneTest>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Starting: Story = { args: { status: 'starting' } };

export const Recording: Story = { args: { status: 'recording', seconds: 5 } };

export const Playing: Story = { args: { status: 'playing' } };

export const Recorded: Story = { args: { status: 'recorded' } };

export const DuringCall: Story = { args: { inCall: true } };
