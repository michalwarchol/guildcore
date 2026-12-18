import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Calendar } from './Calendar';

function renderCalendar(
  props: {
    value?: string;
    min?: string;
    onSelect?: (value: string) => void;
  } = {},
): void {
  render(
    <Calendar
      value={props.value ?? ''}
      min={props.min}
      locale="en-GB"
      onSelect={props.onSelect ?? vi.fn()}
    />,
  );
}

describe('Calendar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens on today with six Monday-first weeks', () => {
    renderCalendar();
    expect(
      screen.getByRole('grid', { name: 'December 2026' }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('columnheader').map((cell) => cell.textContent),
    ).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    const cells = screen.getAllByRole('gridcell');
    expect(cells).toHaveLength(42);
    expect(cells[0]).toHaveTextContent('30');
    const today = screen.getByRole('button', {
      name: 'Friday, 11 December 2026',
    });
    expect(today).toHaveFocus();
    expect(today).toHaveAttribute('aria-current', 'date');
    expect(today).toHaveAttribute('tabindex', '0');
  });

  it('opens on and marks the selected day', () => {
    renderCalendar({ value: '2027-02-14' });
    const day = screen.getByRole('button', {
      name: 'Sunday, 14 February 2027',
    });
    expect(day).toHaveFocus();
    expect(day.closest('td')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('gridcell', { selected: true })).toHaveLength(1);
  });

  it('opens on a minimum later than today and blocks earlier days', () => {
    const onSelect = vi.fn();
    renderCalendar({ min: '2026-12-20', onSelect });
    const first = screen.getByRole('button', {
      name: 'Sunday, 20 December 2026',
    });
    expect(first).toHaveFocus();
    const blocked = screen.getByRole('button', {
      name: 'Saturday, 19 December 2026',
    });
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
    expect(first).not.toHaveAttribute('aria-disabled');

    fireEvent.click(blocked);
    expect(blocked).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('selects a day with the mouse', () => {
    const onSelect = vi.fn();
    renderCalendar({ onSelect });
    fireEvent.click(
      screen.getByRole('button', { name: 'Saturday, 19 December 2026' }),
    );
    expect(onSelect).toHaveBeenLastCalledWith('2026-12-19');
    fireEvent.click(
      screen.getByRole('button', { name: 'Monday, 30 November 2026' }),
    );
    expect(onSelect).toHaveBeenLastCalledWith('2026-11-30');
  });

  it('selects a day with the keyboard', () => {
    const onSelect = vi.fn();
    renderCalendar({ onSelect });
    const grid = screen.getByRole('grid');
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(
      screen.getByRole('button', { name: 'Saturday, 19 December 2026' }),
    ).toHaveFocus();
    fireEvent.keyDown(grid, { key: 'Enter' });
    expect(onSelect).toHaveBeenLastCalledWith('2026-12-19');
    fireEvent.keyDown(grid, { key: 'Home' });
    fireEvent.keyDown(grid, { key: ' ' });
    expect(onSelect).toHaveBeenLastCalledWith('2026-12-14');
  });

  it('leaves other keys to the page', () => {
    renderCalendar();
    const grid = screen.getByRole('grid');
    expect(fireEvent.keyDown(grid, { key: 'Tab' })).toBe(true);
    expect(fireEvent.keyDown(grid, { key: 'ArrowLeft' })).toBe(false);
  });

  it('pages months with the header buttons, clamping the day', () => {
    renderCalendar({ value: '2027-01-31' });
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('February 2027')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Sunday, 28 February 2027' }),
    ).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('December 2026')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Monday, 28 December 2026' }),
    ).toHaveFocus();
  });
});
