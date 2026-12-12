import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './Checkbox';

describe('Checkbox', () => {
  it('reports the new checked state and is labelled and described', () => {
    const onChange = vi.fn();
    render(
      <Checkbox
        id="going"
        label="Going"
        description="2 of 5 slots taken"
        checked={false}
        onChange={onChange}
      />,
    );
    const box = screen.getByRole('checkbox', { name: 'Going' });
    expect(box).toHaveAccessibleDescription('2 of 5 slots taken');
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('can be shown checked and disabled', () => {
    render(
      <Checkbox id="going" label="Going" checked disabled onChange={vi.fn()} />,
    );
    const box = screen.getByRole('checkbox', { name: 'Going' });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
  });
});
