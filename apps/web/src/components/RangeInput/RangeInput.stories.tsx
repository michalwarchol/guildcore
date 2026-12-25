import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { RangeInput } from './RangeInput';

const meta = {
  title: 'Components/RangeInput',
  component: RangeInput,
  args: {
    id: 'range',
    label: 'Volume',
    value: 60,
    min: 0,
    max: 100,
    step: 5,
    onChange: () => undefined,
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <RangeInput {...args} value={value} onChange={setValue} />;
  },
  decorators: [
    (Story) => (
      <div style={{ width: 200 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RangeInput>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Percent: Story = {
  args: { formatValue: (value) => `${value}%` },
};

export const Disabled: Story = { args: { disabled: true } };
