import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dropzone } from './Dropzone';

function renderZone(onFile = vi.fn()): ReturnType<typeof vi.fn> {
  render(
    <Dropzone
      id="icon"
      label="Guild icon"
      accept="image/png,image/jpeg"
      onFile={onFile}
    />,
  );
  return onFile;
}

describe('Dropzone', () => {
  it('activates the file input from the drop area', () => {
    renderZone();

    const input = screen.getByLabelText('Guild icon');
    const heard = vi.fn();
    input.addEventListener('click', heard);
    screen
      .getByText('Drop an image, or click to upload')
      .closest('label')
      ?.click();

    expect(input).toHaveAttribute('type', 'file');
    expect(heard).toHaveBeenCalled();
  });

  it('reports the first dropped file', () => {
    const onFile = renderZone();
    const file = new File(['png'], 'icon.png', { type: 'image/png' });
    const zone = screen.getByText('Drop an image, or click to upload');

    fireEvent.drop(zone, {
      dataTransfer: { files: [file] },
    });

    expect(onFile).toHaveBeenCalledWith(file);
  });
});
