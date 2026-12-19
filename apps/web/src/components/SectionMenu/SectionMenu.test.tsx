import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SectionMenu } from './SectionMenu';

function renderMenu(onRemove = vi.fn()): HTMLElement {
  render(<SectionMenu sectionName="Raids" onRemove={onRemove} />);
  return screen.getByRole('button', { name: 'Actions for Raids' });
}

describe('SectionMenu', () => {
  it('starts closed and toggles the menu from its button', () => {
    const button = renderMenu();
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.pointerDown(button);
    fireEvent.click(button);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes and calls onRemove when Remove is chosen', () => {
    const onRemove = vi.fn();
    fireEvent.click(renderMenu(onRemove));

    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));

    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes on Escape', () => {
    fireEvent.click(renderMenu());
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes on a pointer down outside, but not inside', () => {
    const onRemove = vi.fn();
    fireEvent.click(renderMenu(onRemove));

    fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(onRemove).not.toHaveBeenCalled();
  });
});
