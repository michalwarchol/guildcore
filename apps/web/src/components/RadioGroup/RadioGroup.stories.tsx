import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { RadioGroup } from './RadioGroup';

const meta = {
  title: 'Components/RadioGroup',
  component: RadioGroup,
  args: {
    legend: 'Input mode',
    options: [
      { value: 'voice', label: 'Voice activity' },
      { value: 'key', label: 'Push-to-talk' },
    ],
    value: 'voice',
    onChange: () => undefined,
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <RadioGroup {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof RadioGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithDescriptions: Story = {
  args: {
    options: [
      {
        value: 'voice',
        label: 'Voice activity',
        description: 'Your microphone is on during a call.',
      },
      {
        value: 'key',
        label: 'Push-to-talk',
        description: 'Your microphone is on only while you hold a key.',
      },
    ],
  },
};

export const Disabled: Story = { args: { disabled: true } };
