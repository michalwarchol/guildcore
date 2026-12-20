import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import type { GuildMember } from '../../api/guilds';
import type { MemberSteamProfile } from '../../api/steam';
import { useStoryFetch } from '../../test/story-fetch';
import { publicSteamProfile } from '../MemberSteamProfile/member-steam-fixtures';
import { MemberProfileDialog } from './MemberProfileDialog';

const member: GuildMember = {
  id: 'user-2',
  username: 'rowan',
  displayName: 'Rowan Ash',
  avatarUrl: null,
  joinedAt: '2026-01-01T00:00:00.000Z',
  tier: 'moderator',
};

type SteamState = MemberSteamProfile | null | 'loading';

function SeededDialog({
  steam,
  currentUserId = 'user-1',
}: {
  steam: SteamState;
  currentUserId?: string;
}): React.JSX.Element {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  useStoryFetch((path) => {
    if (steam === 'loading' || path !== `/api/v1/users/${member.id}/steam`) {
      return null;
    }
    return steam
      ? Response.json(steam)
      : Response.json({ message: 'Steam profile not found' }, { status: 404 });
  });
  return (
    <QueryClientProvider client={client}>
      <MemberProfileDialog
        member={member}
        currentUserId={currentUserId}
        onClose={fn()}
      />
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Components/MemberProfileDialog',
  component: MemberProfileDialog,
  args: { member, currentUserId: 'user-1', onClose: fn() },
  render: () => <SeededDialog steam={publicSteamProfile} />,
} satisfies Meta<typeof MemberProfileDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithSteam: Story = {};

export const OwnProfile: Story = {
  render: () => (
    <SeededDialog
      currentUserId={member.id}
      steam={{
        ...publicSteamProfile,
        games: { ...publicSteamProfile.games, viewerLibrary: null },
      }}
    />
  ),
};

export const WithoutSteam: Story = {
  render: () => <SeededDialog steam={null} />,
};

export const Loading: Story = {
  render: () => <SeededDialog steam="loading" />,
};
