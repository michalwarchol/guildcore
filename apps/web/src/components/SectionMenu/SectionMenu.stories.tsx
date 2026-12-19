import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { SectionMenu } from './SectionMenu';

const meta = {
  title: 'Components/SectionMenu',
  component: SectionMenu,
  args: { sectionName: 'Raids', onRemove: fn() },
  decorators: [
    (Story) => (
      <div style={{ position: 'relative', width: 240, minHeight: 120 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Story />
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof SectionMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongName: Story = {
  args: { sectionName: 'Weekend raids and late night dungeon runs' },
};
