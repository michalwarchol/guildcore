import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Textarea } from './Textarea';

describe('Textarea', () => {
  it('connects the label, hint, and error to a field of the given height', () => {
    render(
      <Textarea
        id="description"
        label="Description"
        lines={4}
        hint="Optional."
        error="Keep the description under 500 characters."
      />,
    );

    const field = screen.getByLabelText('Description');
    expect(field.tagName).toBe('TEXTAREA');
    expect(field).toHaveAttribute('rows', '4');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAttribute(
      'aria-describedby',
      'description-hint description-error',
    );
    expect(
      screen.getByText('Keep the description under 500 characters.'),
    ).toHaveAttribute('id', 'description-error');
  });
});
