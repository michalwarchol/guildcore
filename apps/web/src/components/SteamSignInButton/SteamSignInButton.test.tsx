import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SteamSignInButton } from './SteamSignInButton';

describe('SteamSignInButton', () => {
  it('starts signing in', () => {
    const onClick = vi.fn();
    render(<SteamSignInButton onClick={onClick} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Sign in through Steam' }),
    );

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('ignores clicks while Steam is opening', () => {
    const onClick = vi.fn();
    render(<SteamSignInButton onClick={onClick} loading />);

    fireEvent.click(screen.getByRole('button', { name: 'Opening Steam' }));

    expect(onClick).not.toHaveBeenCalled();
  });
});
