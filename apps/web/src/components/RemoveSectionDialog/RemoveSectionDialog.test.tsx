import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RemoveSectionDialog } from './RemoveSectionDialog';

function dismiss(): void {
  fireEvent(
    screen.getByRole('dialog', { name: 'Remove section' }),
    new Event('cancel', { cancelable: true }),
  );
}

describe('RemoveSectionDialog', () => {
  it('names the section and confirms or cancels', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <RemoveSectionDialog
        open
        sectionName="Raids"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Remove section' });
    expect(dialog).toHaveTextContent(
      'Remove Raids? Channels in this section will stay in the server, outside any section.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove section' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cancels when the dialog is dismissed', () => {
    const onCancel = vi.fn();
    render(
      <RemoveSectionDialog
        open
        sectionName="Raids"
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />,
    );
    dismiss();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('locks only the confirm button while removing', () => {
    render(
      <RemoveSectionDialog
        open
        sectionName="Raids"
        pending
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Remove section' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });
});
