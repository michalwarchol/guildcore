import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../Button/Button';
import { LoadingIndicator } from './LoadingIndicator';

const meta = {
  title: 'Components/LoadingIndicator',
  component: LoadingIndicator,
  args: { label: 'Loading messages' },
} satisfies Meta<typeof LoadingIndicator>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Small: Story = { args: { size: 'sm' } };

export const InButton: Story = {
  args: { size: 'sm', label: 'Loading' },
  render: (args) => (
    <Button variant="outline" disabled>
      <LoadingIndicator {...args} />
    </Button>
  ),
};
