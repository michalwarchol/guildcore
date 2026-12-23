import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MicrophoneSelect } from './MicrophoneSelect';

const headset = { deviceId: 'headset', label: 'USB Headset' };
const webcam = { deviceId: 'webcam', label: 'Webcam' };

function renderSelect(
  props: Partial<React.ComponentProps<typeof MicrophoneSelect>> = {},
) {
  const onChange = vi.fn();
  const onAllow = vi.fn();
  render(
    <MicrophoneSelect
      value={null}
      microphones={[headset, webcam]}
      allowed
      onChange={onChange}
      onAllow={onAllow}
      {...props}
    />,
  );
  return { onChange, onAllow };
}

function choose(name: string): void {
  fireEvent.click(screen.getByRole('button', { name: /^Microphone:/ }));
  fireEvent.click(screen.getByRole('option', { name }));
}

describe('MicrophoneSelect', () => {
  it('chooses a microphone', () => {
    const { onChange } = renderSelect();
    expect(
      screen.queryByRole('button', { name: 'Allow microphone' }),
    ).not.toBeInTheDocument();
    choose('Webcam');
    expect(onChange).toHaveBeenCalledExactlyOnceWith(webcam);
  });

  it('goes back to the default one', () => {
    const { onChange } = renderSelect({ value: headset });
    choose('Default');
    expect(onChange).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('names the saved microphone and offers access before it is allowed', () => {
    const { onAllow } = renderSelect({
      value: headset,
      microphones: [],
      allowed: false,
    });
    expect(
      screen.getByRole('button', { name: 'Microphone: USB Headset' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/not connected/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Allow microphone' }));
    expect(onAllow).toHaveBeenCalledOnce();
  });

  it('says when the saved microphone is not connected', () => {
    renderSelect({ value: headset, microphones: [webcam] });
    expect(
      screen.getByRole('button', { name: 'Microphone: USB Headset' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/is not connected/)).toBeInTheDocument();
  });
});
