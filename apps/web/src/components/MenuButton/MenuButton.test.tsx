import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Icons } from '../Icons/Icons';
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

  it('renders an icon before the option label', () => {
    render(
      <MenuButton
        label="Actions"
        options={[
          {
            id: 'settings',
            label: 'Settings',
            icon: Icons.Settings,
            onClick: vi.fn(),
          },
        ]}
        defaultOpen
      />,
    );

    expect(
      screen.getByRole('menuitem', { name: 'Settings' }).querySelector('svg'),
    ).toBeInTheDocument();
  });

  it('uses a custom trigger and shows a header', () => {
    render(
      <MenuButton
        label="Account"
        options={options()}
        header={<p>Rowan Ash</p>}
        renderTrigger={(trigger) => (
          <button type="button" {...trigger}>
            Open account
          </button>
        )}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Open account' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('button', { name: 'Account' }),
    ).not.toBeInTheDocument();

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'Account' })).toBeInTheDocument();
    expect(screen.getByText('Rowan Ash')).toBeInTheDocument();
  });

  it('stays open while a control in the header is used', () => {
    const onClick = vi.fn();
    render(
      <MenuButton
        label="Actions"
        options={options()}
        header={
          <button type="button" onClick={onClick}>
            Louder
          </button>
        }
        defaultOpen
      />,
    );
    const control = screen.getByRole('button', { name: 'Louder' });

    fireEvent.pointerDown(control);
    fireEvent.click(control);

    expect(onClick).toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('is a dialog when there is only a header', () => {
    render(<MenuButton label="Actions" options={[]} header={<p>Volume</p>} />);
    const trigger = screen.getByRole('button', { name: 'Actions' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');

    fireEvent.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Actions' })).toHaveTextContent(
      'Volume',
    );
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes when Escape is pressed', () => {
    render(<MenuButton label="Actions" options={options()} defaultOpen />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
