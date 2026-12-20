import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { UnlinkSteamDialog } from './UnlinkSteamDialog';

function renderDialog(onConfirm = vi.fn(() => Promise.resolve())) {
  render(
    <UnlinkSteamDialog
      open
      pending={false}
      onClose={vi.fn()}
      onConfirm={onConfirm}
    />,
  );
  return onConfirm;
}

function submit(password: string): void {
  fireEvent.change(screen.getByLabelText('Current password'), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
}

describe('UnlinkSteamDialog', () => {
  it('asks for the password before sending', () => {
    const onConfirm = renderDialog();

    submit('');

    expect(
      screen.getByText('Enter your current password.'),
    ).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends the password', () => {
    const onConfirm = renderDialog();

    submit('password123');

    expect(onConfirm).toHaveBeenCalledWith('password123');
  });

  it('shows a wrong password on its field', async () => {
    renderDialog(
      vi.fn(() =>
        Promise.reject(
          new ApiError(
            400,
            { currentPassword: 'currentPassword is incorrect' },
            null,
          ),
        ),
      ),
    );

    submit('wrong');

    expect(
      await screen.findByText('Current password is incorrect.'),
    ).toBeInTheDocument();
  });

  it('explains when Steam was already disconnected', async () => {
    renderDialog(
      vi.fn(() => Promise.reject(new ApiError(404, {}, 'Steam is not linked'))),
    );

    submit('password123');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Steam is no longer connected to this account.',
    );
  });
});
