import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { TimePicker } from './TimePicker';

const meta = {
  title: 'Components/TimePicker',
  component: TimePicker,
  args: {
    id: 'time',
    label: 'Time',
    value: '',
    onChange: () => undefined,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 200, minHeight: 300 }}>
        <Story />
      </div>
    ),
  ],
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <TimePicker {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof TimePicker>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const WithValue: Story = { args: { value: '20:30' } };

export const HalfHourSteps: Story = { args: { value: '18:00', step: 30 } };

export const WithError: Story = {
  args: { value: 'late', error: 'Enter a time like 20:30.' },
};

export const Disabled: Story = { args: { value: '20:30', disabled: true } };
