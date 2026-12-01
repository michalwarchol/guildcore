import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { EmojiSelect } from './EmojiSelect';

const meta = {
  title: 'Components/EmojiSelect',
  component: EmojiSelect,
  args: {
    id: 'emoji',
    label: 'Emoji',
    value: '',
    onChange: () => undefined,
  },
} satisfies Meta<typeof EmojiSelect>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  render: function EmptyStory(args) {
    const [value, setValue] = useState(args.value);
    return <EmojiSelect {...args} value={value} onChange={setValue} />;
  },
};

export const Selected: Story = {
  args: {
    value: '🎧',
  },
  render: function SelectedStory(args) {
    const [value, setValue] = useState(args.value);
    return <EmojiSelect {...args} value={value} onChange={setValue} />;
  },
};

export const Disabled: Story = {
  args: {
    value: '🎮',
    disabled: true,
  },
};

export const Error: Story = {
  args: {
    error: 'Choose an emoji.',
  },
};
