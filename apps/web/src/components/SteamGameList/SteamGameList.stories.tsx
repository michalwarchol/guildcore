import type { Meta, StoryObj } from '@storybook/react-vite';
import { SteamGameList } from './SteamGameList';
import { sampleGames } from './steam-game-fixtures';

const meta = {
  title: 'Components/SteamGameList',
  component: SteamGameList,
  args: {
    games: sampleGames.slice(0, 2),
    label: 'Recently played',
    emptyMessage: 'Nothing played in the past two weeks.',
  },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SteamGameList>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Recent: Story = {};

export const Shared: Story = {
  args: {
    games: sampleGames,
    label: 'Games you both own',
    emptyMessage: 'No games in common.',
  },
};

export const Empty: Story = {
  args: { games: [] },
};
