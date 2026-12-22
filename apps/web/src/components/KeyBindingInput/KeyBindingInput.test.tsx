import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KeyBindingInput } from './KeyBindingInput';

function renderInput(value: string | null = null) {
  const onChange = vi.fn();
  render(<KeyBindingInput label="Key" value={value} onChange={onChange} />);
  return { onChange, button: screen.getByRole('button') };
}

describe('KeyBindingInput', () => {
  it('binds the next key pressed after a click', () => {
    const { onChange, button } = renderInput();
    expect(button).toHaveAccessibleName('Key: Set a key');
    fireEvent.keyDown(button, { code: 'KeyB' });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(button);
    expect(button).toHaveAccessibleName('Key: Press a key…');
    fireEvent.keyDown(button, { code: 'KeyV' });
    expect(onChange).toHaveBeenCalledExactlyOnceWith('KeyV');
  });

  it('shows the bound key', () => {
    expect(renderInput('ControlRight').button).toHaveTextContent('Right Ctrl');
  });

  it('cancels with Escape and when it loses focus', () => {
    const { onChange, button } = renderInput('KeyV');
    fireEvent.click(button);
    fireEvent.keyDown(button, { code: 'Escape' });
    expect(button).toHaveTextContent('V');
    fireEvent.click(button);
    fireEvent.blur(button);
    expect(button).toHaveTextContent('V');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('binds Space without starting again on its release', () => {
    const { onChange, button } = renderInput();
    fireEvent.click(button);
    expect(fireEvent.keyDown(button, { code: 'Space' })).toBe(false);
    expect(fireEvent.keyUp(button, { code: 'Space' })).toBe(false);
    expect(onChange).toHaveBeenCalledWith('Space');
  });

  it('leaves Tab alone and ignores the held key that opened it', () => {
    const { onChange, button } = renderInput();
    fireEvent.click(button);
    fireEvent.keyDown(button, { code: 'Enter', repeat: true });
    expect(fireEvent.keyDown(button, { code: 'Tab' })).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});
