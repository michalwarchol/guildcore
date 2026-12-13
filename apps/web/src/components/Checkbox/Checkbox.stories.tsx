import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Checkbox } from './Checkbox';

const meta = {
  title: 'Components/Checkbox',
  component: Checkbox,
  args: {
    id: 'checkbox',
    label: 'Going',
    checked: false,
    onChange: () => undefined,
  },
  render: function Render(args) {
    const [checked, setChecked] = useState(args.checked);
    return <Checkbox {...args} checked={checked} onChange={setChecked} />;
  },
} satisfies Meta<typeof Checkbox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Unchecked: Story = {};

export const Checked: Story = { args: { checked: true } };

export const WithDescription: Story = {
  args: { description: '3 of 5 slots taken' },
};

export const Disabled: Story = {
  args: { disabled: true, description: 'This event is full' },
};
