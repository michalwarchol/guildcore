import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Dialog } from './Dialog';

function Harness(): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Create a guild"
        titleId="create-guild-title"
      >
        <p>Choose a name</p>
      </Dialog>
    </>
  );
}

function dialogElement(): HTMLDialogElement {
  const dialog = document.querySelector('dialog');
  if (!(dialog instanceof HTMLDialogElement)) {
    throw new Error('Dialog element is missing');
  }
  return dialog;
}

describe('Dialog', () => {
  it('opens with showModal and closes from Escape', () => {
    render(<Harness />);

    expect(dialogElement().open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    const dialog = screen.getByRole('dialog', { name: 'Create a guild' });
    expect(dialogElement().open).toBe(true);

    fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));

    expect(dialogElement().open).toBe(false);
  });

  it('closes from the backdrop and keeps content clicks inside', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    fireEvent.click(screen.getByText('Choose a name'));
    expect(dialogElement().open).toBe(true);

    fireEvent.click(dialogElement());
    expect(dialogElement().open).toBe(false);
  });
});
