import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import {
  DeleteAccountDialog,
  type DeleteAccountDialogProps,
} from './DeleteAccountDialog';

function renderDialog(props: Partial<DeleteAccountDialogProps> = {}) {
  const onConfirm = vi.fn(() => Promise.resolve());
  const onClose = vi.fn();
  render(
    <DeleteAccountDialog
      open
      username="rowan"
      pending={false}
      onClose={onClose}
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onConfirm, onClose };
}

function deleteButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Delete my account' });
}

function submit(password: string): void {
  fireEvent.change(screen.getByLabelText('Username'), {
    target: { value: ' Rowan ' },
  });
  fireEvent.change(screen.getByLabelText('Current password'), {
    target: { value: password },
  });
  fireEvent.click(deleteButton());
}

describe('DeleteAccountDialog', () => {
  it('stays disabled until the username is typed', () => {
    renderDialog();
    expect(deleteButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Username'), {
      target: { value: 'rowan' },
    });
    expect(deleteButton()).toBeEnabled();
  });

  it('is disabled while pending', () => {
    renderDialog({ pending: true });
    fireEvent.change(screen.getByLabelText('Username'), {
      target: { value: 'rowan' },
    });
    expect(deleteButton()).toBeDisabled();
  });

  it('asks for the password before sending', () => {
    const { onConfirm } = renderDialog();

    submit('');

    expect(screen.getByText('Enter your current password.')).toBeVisible();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('sends the password', () => {
    const { onConfirm } = renderDialog();

    submit('password123');

    expect(onConfirm).toHaveBeenCalledWith('password123');
  });

  it('shows a wrong password on its field', async () => {
    renderDialog({
      onConfirm: () =>
        Promise.reject(
          new ApiError(400, { currentPassword: 'is incorrect' }, null),
        ),
    });

    submit('wrong');

    expect(
      await screen.findByText('Current password is incorrect.'),
    ).toBeVisible();
  });

  it.each([
    [
      new ApiError(409, {}, 'Conflict'),
      'Delete the guilds you own before deleting your account.',
    ],
    [new ApiError(429, {}, 'Too many attempts.'), 'Too many attempts.'],
    [new Error('offline'), FORM_MESSAGES.unreachable],
  ])('explains %s', async (error, message) => {
    renderDialog({ onConfirm: () => Promise.reject(error) });

    submit('password123');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('forgets what was typed when cancelled', () => {
    const { onClose } = renderDialog();
    fireEvent.change(screen.getByLabelText('Current password'), {
      target: { value: 'password123' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Current password')).toHaveValue('');
  });
});
