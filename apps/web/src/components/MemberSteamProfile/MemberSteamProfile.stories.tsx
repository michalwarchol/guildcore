import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemberSteamProfile } from './MemberSteamProfile';
import { publicSteamProfile } from './member-steam-fixtures';

const meta = {
  title: 'Components/MemberSteamProfile',
  component: MemberSteamProfile,
  args: { data: publicSteamProfile, self: false },
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MemberSteamProfile>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Public: Story = {};

export const Self: Story = {
  args: {
    self: true,
    data: {
      ...publicSteamProfile,
      games: { ...publicSteamProfile.games, viewerLibrary: null },
    },
  },
};

export const PrivateLibrary: Story = {
  args: {
    data: {
      profile: { ...publicSteamProfile.profile, playing: null },
      games: {
        status: 'private',
        recent: [],
        shared: [],
        viewerLibrary: 'visible',
      },
    },
  },
};

export const PrivateProfile: Story = {
  args: {
    data: {
      profile: {
        ...publicSteamProfile.profile,
        visibility: 'private',
        playing: null,
      },
      games: {
        status: 'private',
        recent: [],
        shared: [],
        viewerLibrary: 'visible',
      },
    },
  },
};

export const ViewerNotLinked: Story = {
  args: {
    data: {
      ...publicSteamProfile,
      games: {
        ...publicSteamProfile.games,
        shared: [],
        viewerLibrary: 'not_linked',
      },
    },
  },
};

export const Unavailable: Story = {
  args: {
    data: {
      profile: {
        personaName: null,
        avatarUrl: null,
        profileUrl: null,
        visibility: 'unknown',
        playing: null,
      },
      games: {
        status: 'unavailable',
        recent: [],
        shared: [],
        viewerLibrary: 'unavailable',
      },
    },
  },
};
