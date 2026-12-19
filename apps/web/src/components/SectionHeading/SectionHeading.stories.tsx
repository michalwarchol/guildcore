import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SectionHeading } from './SectionHeading';

const meta = {
  title: 'Components/SectionHeading',
  component: SectionHeading,
  args: {
    id: 'section-raids',
    name: 'Raids',
    canManage: true,
    onDragStart: fn(),
    onKeyDown: fn(),
    onRemove: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 236, minHeight: 120 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SectionHeading>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Manager: Story = {};

export const Member: Story = { args: { canManage: false } };

export const LongName: Story = {
  args: { name: 'Weekend raids and late night dungeon runs' },
};
