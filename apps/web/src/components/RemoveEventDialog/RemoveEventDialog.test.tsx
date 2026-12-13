import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RemoveEventDialog } from './RemoveEventDialog';

describe('RemoveEventDialog', () => {
  it('names the event and confirms or cancels', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <RemoveEventDialog
        open
        eventName="Raid night"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Remove event' });
    expect(dialog).toHaveTextContent('Remove Raid night?');
    fireEvent.click(screen.getByRole('button', { name: 'Remove event' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('locks the buttons while removing and shows errors', () => {
    render(
      <RemoveEventDialog
        open
        eventName="Raid night"
        pending
        error="Event could not be removed."
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Remove event' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Event could not be removed.',
    );
  });
});
