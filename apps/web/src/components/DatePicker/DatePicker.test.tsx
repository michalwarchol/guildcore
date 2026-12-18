import { fireEvent, render, screen, within } from '@testing-library/react';
import { createRef, useState } from 'react';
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

  it('wires the trigger to the calendar it opens', () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: /^Date/ });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('aria-controls');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute(
      'aria-controls',
      screen.getByRole('dialog').id,
    );
    expect(
      screen.getAllByRole('columnheader').map((cell) => cell.textContent),
    ).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(screen.getAllByRole('gridcell')).toHaveLength(42);
  });

  it('closes on a second trigger click or a pointer outside', () => {
    render(
      <div>
        <Harness />
        <p>Outside</p>
      </div>,
    );
    const trigger = screen.getByRole('button', { name: /^Date/ });
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.pointerDown(screen.getByRole('grid'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByText('Outside'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens on the selected day and marks it', () => {
    render(<Harness initial="2026-03-05" />);
    fireEvent.click(screen.getByRole('button', { name: /^Date/ }));
    expect(screen.getByText('March 2026')).toBeInTheDocument();
    const day = screen.getByRole('button', { name: 'Thursday, 5 March 2026' });
    expect(day).toHaveFocus();
    expect(day).toHaveAttribute('tabindex', '0');
    expect(day.closest('td')).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('button', { name: 'Friday, 6 March 2026' }),
    ).toHaveAttribute('tabindex', '-1');
    expect(
      screen
        .getByRole('button', { name: 'Friday, 6 March 2026' })
        .closest('td'),
    ).toHaveAttribute('aria-selected', 'false');
  });

  it('opens on the minimum when it is later than today', () => {
    render(<Harness min="2027-01-10" />);
    fireEvent.click(screen.getByRole('button', { name: /^Date/ }));
    expect(screen.getByText('January 2027')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Sunday, 10 January 2027' }),
    ).toHaveFocus();
  });

  it('keeps focus on a blocked day without choosing it', () => {
    const onChange = vi.fn();
    render(<Harness min="2026-12-11" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /^Date/ }));
    const past = screen.getByRole('button', {
      name: 'Wednesday, 9 December 2026',
    });
    fireEvent.click(past);
    expect(past).toHaveFocus();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('jumps with End and PageDown and picks with Space', () => {
    const onChange = vi.fn();
    render(<Harness initial="2026-12-30" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /^Date/ }));
    const grid = screen.getByRole('grid');

    fireEvent.keyDown(grid, { key: 'End' });
    expect(
      screen.getByRole('button', { name: 'Sunday, 3 January 2027' }),
    ).toHaveFocus();
    fireEvent.keyDown(grid, { key: 'PageDown' });
    expect(
      screen.getByRole('button', { name: 'Wednesday, 3 February 2027' }),
    ).toHaveFocus();
    fireEvent.keyDown(grid, { key: 'PageDown', shiftKey: true });
    expect(screen.getByText('February 2028')).toBeInTheDocument();
    fireEvent.keyDown(grid, { key: 'PageUp', shiftKey: true });
    expect(screen.getByText('February 2027')).toBeInTheDocument();
    fireEvent.keyDown(grid, { key: 'ArrowLeft' });
    fireEvent.keyDown(grid, { key: 'ArrowUp' });
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    expect(
      screen.getByRole('button', { name: 'Wednesday, 27 January 2027' }),
    ).toHaveFocus();
    fireEvent.keyDown(grid, { key: 'Tab' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.keyDown(grid, { key: ' ' });
    expect(onChange).toHaveBeenCalledWith('2027-01-27');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('starts over when ArrowDown is pressed on the trigger while open', () => {
    render(<Harness initial="2026-12-30" />);
    const trigger = screen.getByRole('button', { name: /^Date/ });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'PageDown' });
    expect(screen.getByText('January 2027')).toBeInTheDocument();

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByText('December 2026')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Wednesday, 30 December 2026' }),
    ).toHaveFocus();
  });

  it('keeps Escape inside and returns focus to the trigger', () => {
    const onOuterKeyDown = vi.fn();
    render(
      <div onKeyDown={onOuterKeyDown}>
        <Harness />
      </div>,
    );
    const trigger = screen.getByRole('button', { name: /^Date/ });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onOuterKeyDown).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });

  it('stays closed while disabled', () => {
    render(
      <DatePicker
        id="date"
        label="Date"
        value="2026-12-11"
        locale="en-GB"
        disabled
        onChange={() => undefined}
      />,
    );
    const trigger = screen.getByRole('button', {
      name: 'Date Fri, 11 Dec 2026',
    });
    expect(trigger).toBeDisabled();
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('forwards the trigger to object and callback refs', () => {
    const objectRef = createRef<HTMLButtonElement>();
    const { unmount } = render(
      <DatePicker
        id="date"
        label="Date"
        value=""
        ref={objectRef}
        onChange={() => undefined}
      />,
    );
    expect(objectRef.current).toBe(
      screen.getByRole('button', { name: /^Date/ }),
    );
    unmount();
    expect(objectRef.current).toBeNull();

    const callbackRef = vi.fn();
    render(
      <DatePicker
        id="date"
        label="Date"
        value=""
        ref={callbackRef}
        onChange={() => undefined}
      />,
    );
    expect(callbackRef).toHaveBeenLastCalledWith(
      screen.getByRole('button', { name: /^Date/ }),
    );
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
