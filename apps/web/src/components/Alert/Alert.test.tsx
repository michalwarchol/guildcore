import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Alert } from './Alert';
import styles from './Alert.module.scss';

describe('Alert', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the message and dismisses it from the button', () => {
    const onDismiss = vi.fn();
    render(<Alert message="Message copied" onDismiss={onDismiss} />);

    expect(screen.getByRole('status')).toHaveTextContent('Message copied');
    expect(screen.getByRole('status')).toHaveClass(styles.info);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('dismisses itself after a few seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<Alert message="Message copied" onDismiss={onDismiss} />);

    vi.advanceTimersByTime(4000);

    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('uses an alert role for an error', () => {
    render(
      <Alert
        message="Message could not be copied."
        variant="danger"
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveClass(styles.danger);
  });
});
