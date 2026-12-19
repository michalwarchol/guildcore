import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { RemoveSectionDialog } from './RemoveSectionDialog';

const meta = {
  title: 'Components/RemoveSectionDialog',
  component: RemoveSectionDialog,
  args: {
    open: true,
    sectionName: 'Raids',
    onCancel: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof RemoveSectionDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Removing: Story = { args: { pending: true } };

export const LongName: Story = {
  args: { sectionName: 'Weekend raids and late night dungeon runs' },
};

export const WithError: Story = {
  args: { error: 'Section could not be removed.' },
};
