import type { Meta, StoryObj } from '@storybook/react-vite';
import { Textarea } from './Textarea';

const meta = {
  title: 'Components/Textarea',
  component: Textarea,
  args: {
    id: 'description',
    label: 'Description',
    name: 'description',
    lines: 4,
  },
} satisfies Meta<typeof Textarea>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithHint: Story = {
  args: {
    hint: 'Optional.',
  },
};

export const WithError: Story = {
  args: {
    error: 'Keep the description under 500 characters.',
    defaultValue: 'A description that is far too long.',
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    defaultValue: 'Weeknight raids and voice chat.',
  },
};
