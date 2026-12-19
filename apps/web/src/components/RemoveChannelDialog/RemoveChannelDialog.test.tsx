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

  it('locks only the confirm button while removing', () => {
    render(
      <RemoveChannelDialog
        open
        channelName="general"
        pending
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Remove channel' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });
});
