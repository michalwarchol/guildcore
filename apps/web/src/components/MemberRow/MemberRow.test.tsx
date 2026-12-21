import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GuildMember } from '../../api/guilds';
import type { MenuOption } from '../MenuButton/MenuButton';
import { MemberRow } from './MemberRow';

const member: GuildMember = {
  id: 'user-1',
  username: 'rowan',
  displayName: 'Rowan Ash',
  avatarUrl: null,
  joinedAt: '2026-01-01T00:00:00.000Z',
  tier: 'member',
};

describe('MemberRow', () => {
  it.each(['administrator', 'moderator', 'member'] as const)(
    'shows the %s tier on the avatar and name',
    (tier) => {
      const { container } = render(<MemberRow member={{ ...member, tier }} />);

      expect(container.querySelectorAll(`[data-tier="${tier}"]`)).toHaveLength(
        2,
      );
    },
  );

  it('names an elevated tier for screen readers', () => {
    render(<MemberRow member={{ ...member, tier: 'administrator' }} />);

    expect(screen.getByText(', Administrator')).toBeInTheDocument();
  });

  it('shows the display name, username, and avatar initials', () => {
    render(<MemberRow member={member} />);

    expect(screen.getByText('Rowan Ash')).toBeInTheDocument();
    expect(screen.getByText('rowan')).toBeInTheDocument();
    expect(screen.getByText('RA')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions for Rowan Ash' }),
    ).not.toBeInTheDocument();
  });

  it('runs the remove action from the menu', () => {
    const onRemove = vi.fn();
    const options: MenuOption[] = [
      {
        id: 'remove',
        label: 'Remove from guild',
        variant: 'danger',
        onClick: onRemove,
      },
    ];
    render(<MemberRow member={member} options={options} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for Rowan Ash' }),
    );
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Remove from guild' }),
    );

    expect(onRemove).toHaveBeenCalledWith('remove');
  });

  it('shows the Steam game in place of the username', () => {
    render(<MemberRow member={member} playing="Counter-Strike 2" />);

    expect(screen.getByTitle('Playing Counter-Strike 2')).toBeInTheDocument();
    expect(screen.queryByText('rowan')).not.toBeInTheDocument();
  });

  it('opens the profile from the name', () => {
    const onOpenProfile = vi.fn();
    render(<MemberRow member={member} onOpenProfile={onOpenProfile} />);

    fireEvent.click(screen.getByRole('button', { name: /Rowan Ash/ }));

    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });

  it('marks an offline member so they can be dimmed', () => {
    const { container, rerender } = render(<MemberRow member={member} />);
    expect(container.firstElementChild).toHaveAttribute(
      'data-presence',
      'online',
    );

    rerender(<MemberRow member={member} offline />);
    expect(container.firstElementChild).toHaveAttribute(
      'data-presence',
      'offline',
    );
  });
});
