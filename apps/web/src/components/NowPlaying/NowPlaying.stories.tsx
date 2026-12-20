import type { Meta, StoryObj } from '@storybook/react-vite';
import { NowPlaying } from './NowPlaying';

const meta = {
  title: 'Components/NowPlaying',
  component: NowPlaying,
  args: { game: 'Counter-Strike 2' },
  decorators: [
    (Story) => (
      <div style={{ width: 200 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NowPlaying>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongName: Story = {
  args: {
    game: 'Warhammer 40,000: Space Marine 2 - Ultra Edition Season Pass',
  },
};
