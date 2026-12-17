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

  it('shows the notifications slot next to the account avatar', () => {
    render(
      <Header
        guilds={[]}
        selectedGuildId=""
        onGuildChange={vi.fn()}
        user={{ displayName: 'Rowan Ash', username: 'rowan', avatarUrl: null }}
        notifications={<button type="button">Notifications</button>}
      />,
    );
    const bell = screen.getByRole('button', { name: 'Notifications' });
    const avatar = screen.getByRole('button', { name: 'Rowan Ash' });
    expect(bell.parentElement).toBe(avatar.closest('header > div:last-child'));
    expect(
      bell.compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
