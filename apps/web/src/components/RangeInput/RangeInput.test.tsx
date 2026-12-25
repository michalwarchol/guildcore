import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RangeInput } from './RangeInput';

describe('RangeInput', () => {
  it('is labelled, words its value and reports a number', () => {
    const onChange = vi.fn();
    render(
      <RangeInput
        id="volume"
        label="Volume"
        min={0}
        max={100}
        step={5}
        value={60}
        formatValue={(value) => `${value}%`}
        onChange={onChange}
      />,
    );
    const slider = screen.getByRole('slider', { name: 'Volume' });
    expect(slider).toHaveValue('60');
    expect(slider).toHaveAttribute('aria-valuetext', '60%');
    expect(screen.getByText('60%')).toBeInTheDocument();

    fireEvent.change(slider, { target: { value: '25' } });
    expect(onChange).toHaveBeenCalledWith(25);
  });

  it('can be disabled', () => {
    render(
      <RangeInput
        id="volume"
        label="Volume"
        value={60}
        disabled
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('slider', { name: 'Volume' })).toBeDisabled();
  });
});
