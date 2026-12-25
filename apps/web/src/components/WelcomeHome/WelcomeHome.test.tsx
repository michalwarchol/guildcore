import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { WelcomeHome } from './WelcomeHome';

it('welcomes a user without guilds and starts a guild', () => {
  const onCreateGuild = vi.fn();
  render(<WelcomeHome displayName="Rowan Ash" onCreateGuild={onCreateGuild} />);
  expect(
    screen.getByRole('heading', { level: 1, name: 'Welcome to Guildcore' }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Rowan Ash/)).toBeInTheDocument();
  expect(screen.getByText(/invite link/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Create a guild' }));
  expect(onCreateGuild).toHaveBeenCalledOnce();
});
