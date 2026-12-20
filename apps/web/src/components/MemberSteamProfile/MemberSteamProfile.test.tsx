import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MemberSteamProfile } from './MemberSteamProfile';
import { publicSteamProfile } from './member-steam-fixtures';

describe('MemberSteamProfile', () => {
  it('shows the Steam persona, current game, and both game lists', () => {
    render(<MemberSteamProfile data={publicSteamProfile} self={false} />);

    expect(screen.getByText('rowan_ash')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'View Steam profile' }),
    ).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByTitle('Playing Counter-Strike 2')).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: 'Recently played' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: 'Games you both own' }),
    ).toBeInTheDocument();
  });

  it('leaves out shared games on your own profile', () => {
    render(
      <MemberSteamProfile
        data={{
          ...publicSteamProfile,
          games: { ...publicSteamProfile.games, viewerLibrary: null },
        }}
        self
      />,
    );

    expect(
      screen.queryByRole('heading', { name: 'Games you both own' }),
    ).not.toBeInTheDocument();
  });

  it('explains a private library instead of listing games', () => {
    render(
      <MemberSteamProfile
        data={{
          ...publicSteamProfile,
          games: {
            status: 'private',
            recent: [],
            shared: [],
            viewerLibrary: 'visible',
          },
        }}
        self={false}
      />,
    );

    expect(
      screen.getByText('Game details are private on Steam.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('asks a viewer without Steam to connect it to compare games', () => {
    render(
      <MemberSteamProfile
        data={{
          ...publicSteamProfile,
          games: {
            ...publicSteamProfile.games,
            shared: [],
            viewerLibrary: 'not_linked',
          },
        }}
        self={false}
      />,
    );

    expect(
      screen.getByText(/Connect Steam in Settings → Account/),
    ).toBeInTheDocument();
  });
});
