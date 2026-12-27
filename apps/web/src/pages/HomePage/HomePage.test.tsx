import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { routes } from '../../routes';
import { HomePage } from './HomePage';

describe('HomePage', () => {
  it('leaves the app header off the public page', () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
  });

  it('opens the login page from the sign in button', async () => {
    render(
      <MemoryRouter initialEntries={[routes.home]}>
        <Routes>
          <Route path={routes.home} element={<HomePage />} />
          <Route path={routes.login} element={<p>Login page</p>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });
});
