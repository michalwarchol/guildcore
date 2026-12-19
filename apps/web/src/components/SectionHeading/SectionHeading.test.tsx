import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SectionHeading, type SectionHeadingProps } from './SectionHeading';

function renderHeading(props: Partial<SectionHeadingProps> = {}): void {
  render(
    <SectionHeading
      id="section-raids"
      name="Raids"
      canManage
      onDragStart={vi.fn()}
      onKeyDown={vi.fn()}
      onRemove={vi.fn()}
      {...props}
    />,
  );
}

describe('SectionHeading', () => {
  it('lets managers drag, focus and act on the section', () => {
    renderHeading();
    const heading = screen.getByRole('heading', { level: 2, name: 'Raids' });
    expect(heading).toHaveAttribute('id', 'section-raids');
    expect(heading).toHaveAttribute('draggable', 'true');
    expect(heading).toHaveAttribute('tabindex', '0');
    expect(
      screen.getByRole('button', { name: 'Actions for Raids' }),
    ).toBeInTheDocument();
  });

  it('shows members a plain heading', () => {
    renderHeading({ canManage: false });
    const heading = screen.getByRole('heading', { name: 'Raids' });
    expect(heading).toHaveAttribute('draggable', 'false');
    expect(heading).not.toHaveAttribute('tabindex');
    expect(
      screen.queryByRole('button', { name: 'Actions for Raids' }),
    ).not.toBeInTheDocument();
  });

  it('passes drag starts and key presses on the heading through', () => {
    const onDragStart = vi.fn();
    const onKeyDown = vi.fn();
    renderHeading({ onDragStart, onKeyDown });
    const heading = screen.getByRole('heading', { name: 'Raids' });

    fireEvent.dragStart(heading);
    fireEvent.keyDown(heading, { key: 'ArrowDown' });

    expect(onDragStart).toHaveBeenCalledTimes(1);
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onKeyDown.mock.calls[0]?.[0]).toMatchObject({ key: 'ArrowDown' });
  });

  it('calls onRemove from the actions menu', () => {
    const onRemove = vi.fn();
    renderHeading({ onRemove });

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Raids' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));

    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});
