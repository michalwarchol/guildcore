import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MicrophoneTest } from './MicrophoneTest';

function renderTest(
  props: Partial<React.ComponentProps<typeof MicrophoneTest>> = {},
) {
  const handlers = { onStart: vi.fn(), onFinish: vi.fn(), onReplay: vi.fn() };
  render(
    <MicrophoneTest
      status="idle"
      seconds={0}
      inCall={false}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe('MicrophoneTest', () => {
  it('starts with Test', () => {
    const { onStart } = renderTest();
    fireEvent.click(screen.getByRole('button', { name: 'Test' }));
    expect(onStart).toHaveBeenCalledOnce();
  });

  it('ends with Finish and shows the time apart from the status', () => {
    const { onStart, onFinish } = renderTest({
      status: 'recording',
      seconds: 5,
    });
    expect(screen.getByRole('status')).toHaveTextContent(/^Recording…$/);
    expect(screen.getByText('0:05')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(onFinish).toHaveBeenCalledOnce();
    expect(onStart).not.toHaveBeenCalled();
  });

  it('does not start twice while waiting for the microphone', () => {
    const { onStart } = renderTest({ status: 'starting' });
    fireEvent.click(screen.getByRole('button', { name: 'Test' }));
    expect(onStart).not.toHaveBeenCalled();
  });

  it('offers the recording again', () => {
    const { onReplay } = renderTest({ status: 'recorded' });
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(onReplay).toHaveBeenCalledOnce();
  });

  it('says that a call does not hear the test', () => {
    renderTest({ inCall: true });
    expect(screen.getByText(/Others in the call/)).toBeInTheDocument();
  });
});
