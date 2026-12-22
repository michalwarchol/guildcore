import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RadioGroup } from './RadioGroup';

const options = [
  { value: 'a', label: 'First', description: 'The first one' },
  { value: 'b', label: 'Second' },
] as const;

describe('RadioGroup', () => {
  it('names the group and reports the chosen option', () => {
    const onChange = vi.fn();
    render(
      <RadioGroup
        legend="Order"
        options={options}
        value="a"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('group', { name: 'Order' })).toBeInTheDocument();
    const first = screen.getByRole('radio', { name: 'First' });
    expect(first).toBeChecked();
    expect(first).toHaveAccessibleDescription('The first one');

    fireEvent.click(screen.getByRole('radio', { name: 'Second' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('b');
  });

  it('can be disabled', () => {
    render(
      <RadioGroup
        legend="Order"
        options={options}
        value="a"
        disabled
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Second' })).toBeDisabled();
  });
});
