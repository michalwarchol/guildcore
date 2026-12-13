import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TimePicker } from './TimePicker';

function Harness({
  initial = '',
  onChange = () => undefined,
}: {
  initial?: string;
  onChange?: (value: string) => void;
}): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <>
      <TimePicker
        id="time"
        label="Time"
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
      <button type="button">Elsewhere</button>
    </>
  );
}

describe('TimePicker', () => {
  it('opens near the current value and picks with the keyboard', () => {
    const onChange = vi.fn();
    render(<Harness initial="20:00" onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Time' });
    expect(screen.getByRole('listbox', { hidden: true })).not.toBeVisible();

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveAttribute('aria-expanded', 'true');
    const active = input.getAttribute('aria-activedescendant');
    expect(active && document.getElementById(active)).toHaveTextContent(
      '20:00',
    );

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('20:15');
    expect(input).toHaveValue('20:15');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('picks a suggestion with the mouse', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Time' }));
    fireEvent.click(screen.getByRole('option', { name: '09:45' }));
    expect(onChange).toHaveBeenCalledWith('09:45');
  });

  it.each([
    ['2030', '20:30'],
    ['9', '09:00'],
    ['8pm', '20:00'],
    ['7.15', '07:15'],
  ])('normalises %s to %s when focus leaves', (typed, expected) => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Time' });
    input.focus();
    fireEvent.change(input, { target: { value: typed } });
    fireEvent.blur(input, { relatedTarget: screen.getByText('Elsewhere') });
    expect(onChange).toHaveBeenLastCalledWith(expected);
    expect(input).toHaveValue(expected);
  });

  it('keeps unreadable text so the form can report it', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Time' });
    fireEvent.change(input, { target: { value: 'late' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith('late');
  });

  it('closes on Escape without changing the value', () => {
    const onChange = vi.fn();
    render(<Harness initial="10:00" onChange={onChange} />);
    const input = screen.getByRole('combobox', { name: 'Time' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(onChange).not.toHaveBeenCalled();
  });
});
