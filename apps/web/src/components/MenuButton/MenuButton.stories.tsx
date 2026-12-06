import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { MenuButton, type MenuOption } from './MenuButton';

const options: MenuOption[] = [
  { id: 'edit', label: 'Edit', onClick: fn() },
  { id: 'copy', label: 'Copy text', onClick: fn() },
  { id: 'remove', label: 'Remove', variant: 'danger', onClick: fn() },
];

const meta = {
  title: 'Components/MenuButton',
  component: MenuButton,
  args: {
    label: 'Actions for general',
    options,
    defaultOpen: false,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 240, display: 'flex', justifyContent: 'flex-end' }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MenuButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Open: Story = {
  args: {
    defaultOpen: true,
  },
};

export const DangerWithDivider: Story = {
  args: {
    defaultOpen: true,
    options: [
      { id: 'copy', label: 'Copy text', divider: true, onClick: fn() },
      { id: 'remove', label: 'Remove', variant: 'danger', onClick: fn() },
    ],
  },
};
