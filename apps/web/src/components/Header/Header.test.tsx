import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Header } from './Header';

function renderHeader(handlers: {
  onOpenUserSettings?: () => void;
  onLogout?: () => void;
}): void {
  render(
    <Header
      guilds={[{ id: 'ashen', name: 'Ashen Keep', iconUrl: null }]}
      selectedGuildId="ashen"
      onGuildChange={vi.fn()}
      user={{ displayName: 'Rowan Ash', username: 'rowan', avatarUrl: null }}
      {...handlers}
    />,
  );
}

describe('Header', () => {
  it('opens the account menu from the avatar', () => {
    renderHeader({});

    const avatar = screen.getByRole('button', { name: 'Rowan Ash' });
    expect(avatar).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(avatar);

    expect(avatar).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getByText('@rowan')).toBeInTheDocument();
    for (const name of ['User settings', 'Log out']) {
      expect(
        screen.getByRole('menuitem', { name }).querySelector('svg'),
      ).toBeInTheDocument();
    }
  });

  it('calls the settings and logout handlers', () => {
    const onOpenUserSettings = vi.fn();
    const onLogout = vi.fn();
    renderHeader({ onOpenUserSettings, onLogout });
    const avatar = screen.getByRole('button', { name: 'Rowan Ash' });

    fireEvent.click(avatar);
    fireEvent.click(screen.getByRole('menuitem', { name: 'User settings' }));
    expect(onOpenUserSettings).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.click(avatar);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Log out' }));
    expect(onLogout).toHaveBeenCalledOnce();
  });
});
