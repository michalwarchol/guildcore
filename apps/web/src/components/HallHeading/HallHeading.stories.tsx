import type { Meta, StoryObj } from '@storybook/react-vite';
import { HallHeading } from './HallHeading';

const meta = {
  title: 'Components/HallHeading',
  component: HallHeading,
  args: { title: 'Ashen Keep', subtitle: 'Good evening, Rowan Ash' },
} satisfies Meta<typeof HallHeading>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Letters outside the brand font put the whole title in the system font. */
export const OtherLetters: Story = { args: { title: 'Żółta Twierdza' } };
