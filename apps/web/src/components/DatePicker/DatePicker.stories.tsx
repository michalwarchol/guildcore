import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { toDateValue } from '../../events/event-time';
import { DatePicker } from './DatePicker';

const today = toDateValue(new Date());

const meta = {
  title: 'Components/DatePicker',
  component: DatePicker,
  args: {
    id: 'date',
    label: 'Date',
    value: '',
    min: today,
    onChange: () => undefined,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 280, minHeight: 380 }}>
        <Story />
      </div>
    ),
  ],
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <DatePicker {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof DatePicker>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const WithValue: Story = { args: { value: today } };

export const WithError: Story = { args: { error: 'Choose a date.' } };

export const Disabled: Story = { args: { value: today, disabled: true } };
