import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoadingIndicator } from './LoadingIndicator';

describe('LoadingIndicator', () => {
  it('says what is loading and hides the wheel from assistive technology', () => {
    render(<LoadingIndicator label="Loading messages" />);

    const label = screen.getByText('Loading messages');
    expect(label).not.toHaveAttribute('aria-hidden');
    expect(label.previousElementSibling).toHaveAttribute('aria-hidden', 'true');
  });

  it('names a button it is placed in', () => {
    render(
      <button type="button">
        <LoadingIndicator size="sm" label="Loading" />
      </button>,
    );

    expect(screen.getByRole('button', { name: 'Loading' })).toBeInTheDocument();
  });
});
