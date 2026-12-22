import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { KeyBindingInput } from './KeyBindingInput';

const meta = {
  title: 'Components/KeyBindingInput',
  component: KeyBindingInput,
  args: {
    label: 'Push-to-talk key',
    value: null,
    onChange: () => undefined,
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <KeyBindingInput {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof KeyBindingInput>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Bound: Story = { args: { value: 'KeyV' } };
