import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { toDateValue } from '../../events/event-time';
import { Calendar } from './Calendar';

const today = new Date();
const todayValue = toDateValue(today);
const nextWeek = toDateValue(
  new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7),
);

const meta = {
  title: 'Components/Calendar',
  component: Calendar,
  args: {
    value: '',
    onSelect: () => undefined,
  },
  decorators: [
    (Story) => (
      <div
        style={{
          display: 'inline-block',
          padding: 'var(--space-12)',
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-8)',
        }}
      >
        <Story />
      </div>
    ),
  ],
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <Calendar {...args} value={value} onSelect={setValue} />;
  },
} satisfies Meta<typeof Calendar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Today: Story = {};

export const WithValue: Story = { args: { value: nextWeek } };

export const WithMinimum: Story = { args: { min: todayValue } };

export const MinimumLaterThanToday: Story = { args: { min: nextWeek } };

export const OtherLocale: Story = {
  args: { locale: 'pl-PL', value: todayValue },
};
