import type { Meta, StoryObj } from '@storybook/react-vite';
import { RemoveMessageDialog } from './RemoveMessageDialog';

const meta = {
  title: 'Components/RemoveMessageDialog',
  component: RemoveMessageDialog,
  args: {
    open: true,
    authorName: 'Mina Vale',
    excerpt: 'Raid starts at 20:00, bring flasks and repair before you log in.',
    onCancel: () => undefined,
    onConfirm: () => undefined,
  },
} satisfies Meta<typeof RemoveMessageDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithoutExcerpt: Story = { args: { excerpt: null } };

export const Removing: Story = { args: { pending: true } };

export const WithError: Story = {
  args: { error: 'Message could not be removed.' },
};
