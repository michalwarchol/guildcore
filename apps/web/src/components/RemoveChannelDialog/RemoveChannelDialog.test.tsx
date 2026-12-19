import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RemoveChannelDialog } from './RemoveChannelDialog';

function dismiss(): void {
  fireEvent(
    screen.getByRole('dialog', { name: 'Remove channel' }),
    new Event('cancel', { cancelable: true }),
  );
}

describe('RemoveChannelDialog', () => {
  it('names the channel and confirms or cancels', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <RemoveChannelDialog
        open
        channelName="general"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Remove channel' });
    expect(dialog).toHaveTextContent('Remove general? This cannot be undone.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove channel' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cancels when the dialog is dismissed', () => {
    const onCancel = vi.fn();
    render(
      <RemoveChannelDialog
        open
        channelName="general"
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />,
    );
    dismiss();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cannot be cancelled or dismissed while removing', () => {
    const onCancel = vi.fn();
    render(
      <RemoveChannelDialog
        open
        channelName="general"
        pending
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />,
    );
    const confirm = screen.getByRole('button', { name: 'Remove channel' });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    dismiss();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('shows why the removal failed', () => {
    render(
      <RemoveChannelDialog
        open
        channelName="general"
        error="Channel could not be removed."
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Channel could not be removed.',
    );
    expect(
      screen.getByRole('button', { name: 'Remove channel' }),
    ).toBeEnabled();
  });
});
