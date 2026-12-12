import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatePicker } from './DatePicker';

function Harness({
  initial = '',
  min,
  onChange = () => undefined,
}: {
  initial?: string;
  min?: string;
  onChange?: (value: string) => void;
}): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <DatePicker
      id="date"
      label="Date"
      value={value}
      min={min}
      locale="en-GB"
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe('DatePicker', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens on today and picks a day with the mouse', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const trigger = screen.getByRole('button', { name: 'Date Choose a date' });
    fireEvent.click(trigger);

    const calendar = screen.getByRole('dialog', { name: 'Choose date' });
    expect(within(calendar).getByText('December 2026')).toBeInTheDocument();
    const today = within(calendar).getByRole('button', {
      name: 'Friday, 11 December 2026',
    });
    expect(today).toHaveFocus();
    expect(today).toHaveAttribute('aria-current', 'date');

    fireEvent.click(
      within(calendar).getByRole('button', {
        name: 'Saturday, 19 December 2026',
      }),
    );
    expect(onChange).toHaveBeenCalledWith('2026-12-19');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Date Sat, 19 Dec 2026' }),
    ).toHaveFocus();
  });

  it('moves with the keyboard across weeks and months', () => {
    const onChange = vi.fn();
    render(<Harness initial="2026-12-30" onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole('button', { name: /^Date/ }), {
      key: 'ArrowDown',
    });
    const grid = screen.getByRole('grid');

    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(screen.getByText('January 2027')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Wednesday, 6 January 2027' }),
    ).toHaveFocus();

    fireEvent.keyDown(grid, { key: 'Home' });
    fireEvent.keyDown(grid, { key: 'PageUp' });
    expect(
      screen.getByRole('button', { name: 'Friday, 4 December 2026' }),
    ).toHaveFocus();
    fireEvent.keyDown(grid, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('2026-12-04');
  });

  it('blocks days before the minimum and closes on Escape', () => {
    const onChange = vi.fn();
    render(<Harness min="2026-12-11" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /^Date/ }));
    const past = screen.getByRole('button', {
      name: 'Thursday, 10 December 2026',
    });
    expect(past).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(past);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('pages months with the header buttons', () => {
    render(<Harness initial="2026-01-31" />);
    fireEvent.click(screen.getByRole('button', { name: /^Date/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('February 2026')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Saturday, 28 February 2026' }),
    ).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('January 2026')).toBeInTheDocument();
  });

  it('shows an error and links it to the trigger', () => {
    render(
      <DatePicker
        id="date"
        label="Date"
        value=""
        onChange={() => undefined}
        error="Choose a date."
      />,
    );
    const trigger = screen.getByRole('button', { name: /^Date/ });
    expect(trigger).toHaveAttribute('aria-invalid', 'true');
    expect(trigger).toHaveAccessibleDescription('Choose a date.');
  });
});
