import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SteamIntegrationCard } from './SteamIntegrationCard';
import { linkedSteam } from './steam-integration-fixtures';

function renderCard(
  props: Partial<React.ComponentProps<typeof SteamIntegrationCard>> = {},
) {
  const handlers = {
    onConnect: vi.fn(),
    onShowOnProfileChange: vi.fn(),
    onDisconnect: vi.fn(),
  };
  render(
    <SteamIntegrationCard
      integration={{ linked: false }}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe('SteamIntegrationCard', () => {
  it('offers to connect an unlinked account', () => {
    const { onConnect } = renderCard();

    fireEvent.click(screen.getByRole('button', { name: 'Connect Steam' }));

    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it('cannot connect twice while Steam opens', () => {
    renderCard({ connecting: true });

    expect(
      screen.getByRole('button', { name: 'Opening Steam' }),
    ).toBeDisabled();
  });

  it('can start again while Steam is open in the browser', () => {
    const { onConnect } = renderCard({ waitingForBrowser: true });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Finish connecting Steam in your browser.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Connect Steam' }));
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it('shows the linked account with its SteamID as text', () => {
    renderCard({ integration: linkedSteam });

    expect(screen.getByText('rowan_ash')).toBeInTheDocument();
    expect(screen.getByText('SteamID 76561197960287930')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'View Steam profile' }),
    ).toHaveAttribute('href', 'https://steamcommunity.com/id/rowan_ash/');
    expect(screen.queryByRole('button', { name: 'Connect Steam' })).toBeNull();
  });

  it('hides the account from members', () => {
    const { onShowOnProfileChange } = renderCard({ integration: linkedSteam });

    const toggle = screen.getByRole('checkbox', { name: 'Show on my profile' });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);

    expect(onShowOnProfileChange).toHaveBeenCalledWith(false);
  });

  it('asks to disconnect', () => {
    const { onDisconnect } = renderCard({ integration: linkedSteam });

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Steam' }));

    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it('explains a private Steam profile', () => {
    renderCard({ integration: { ...linkedSteam, visibility: 'private' } });

    expect(
      screen.getByText(/Your Steam profile is private/),
    ).toBeInTheDocument();
  });

  it('reports a connection that could not be loaded', () => {
    renderCard({ integration: undefined, loadError: true });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Steam connection could not be loaded.',
    );
  });
});
