import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { MicrophoneSelect } from './MicrophoneSelect';

const headset = { deviceId: 'headset', label: 'USB Headset' };
const webcam = { deviceId: 'webcam', label: 'Webcam Microphone' };

const meta = {
  title: 'Components/MicrophoneSelect',
  component: MicrophoneSelect,
  args: {
    value: null,
    microphones: [headset, webcam],
    allowed: true,
    onChange: () => undefined,
    onAllow: () => undefined,
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <MicrophoneSelect {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof MicrophoneSelect>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Allowed: Story = {};

export const NotAllowed: Story = { args: { allowed: false, microphones: [] } };

export const NotConnected: Story = {
  args: { value: headset, microphones: [webcam] },
};

export const Disabled: Story = { args: { disabled: true } };
