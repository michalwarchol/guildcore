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
};

describe('MemberRow', () => {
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
});
