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
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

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

  it('cannot be cancelled or dismissed while removing', () => {
    const onCancel = vi.fn();
    render(
      <RemoveSectionDialog
        open
        sectionName="Raids"
        pending
        onCancel={onCancel}
        onConfirm={vi.fn()}
      />,
    );
    const confirm = screen.getByRole('button', { name: 'Remove section' });
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    dismiss();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('shows why the removal failed', () => {
    render(
      <RemoveSectionDialog
        open
        sectionName="Raids"
        error="Section could not be removed."
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Section could not be removed.',
    );
    expect(
      screen.getByRole('button', { name: 'Remove section' }),
    ).toBeEnabled();
  });
});
