import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MenuButton, type MenuOption } from './MenuButton';
import styles from './MenuButton.module.scss';

function options(): MenuOption[] {
  return [
    { id: 'edit', label: 'Edit', onClick: vi.fn() },
    { id: 'copy', label: 'Copy text', divider: true, onClick: vi.fn() },
    { id: 'remove', label: 'Remove', variant: 'danger', onClick: vi.fn() },
  ];
}

describe('MenuButton', () => {
  it('opens and closes from the button', () => {
    render(<MenuButton label="Actions for general" options={options()} />);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for general' }),
    );
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for general' }),
    );
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('calls the option with its id and closes the menu', () => {
    const menuOptions = options();
    render(<MenuButton label="Actions" options={menuOptions} defaultOpen />);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));

    expect(menuOptions[0]?.onClick).toHaveBeenCalledWith('edit');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('marks a danger option and a divider', () => {
    render(<MenuButton label="Actions" options={options()} defaultOpen />);

    expect(screen.getByRole('menuitem', { name: 'Remove' })).toHaveClass(
      styles.danger,
    );
    expect(screen.getByRole('menuitem', { name: 'Copy text' })).toHaveClass(
      styles.divider,
    );
  });

  it('closes when the pointer goes outside', () => {
    render(<MenuButton label="Actions" options={options()} defaultOpen />);

    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes when Escape is pressed', () => {
    render(<MenuButton label="Actions" options={options()} defaultOpen />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
