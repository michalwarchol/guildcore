import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGE_TEXT_LIMIT } from '../../api/messages';
import { MessageComposer } from './MessageComposer';

const NO_FILES = { images: [], attachments: [] };

function file(name: string, type: string, size = 100): File {
  const created = new File(['x'], name, { type });
  Object.defineProperty(created, 'size', { value: size });
  return created;
}

function pick(label: 'Image files' | 'Attachment files', files: File[]): void {
  fireEvent.change(screen.getByLabelText(label), { target: { files } });
}

function composer(onSend = vi.fn()) {
  render(<MessageComposer channelName="general" onSend={onSend} />);
  return screen.getByLabelText('Message #general');
}

describe('MessageComposer', () => {
  it('sends trimmed text when Enter is pressed', () => {
    const onSend = vi.fn();
    const field = composer(onSend);

    fireEvent.change(field, { target: { value: '  Hello  ' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSend).toHaveBeenCalledWith('Hello', NO_FILES);
  });

  it('inserts a newline instead of sending when Shift+Enter is pressed', () => {
    const onSend = vi.fn();
    const field = composer(onSend);

    fireEvent.change(field, { target: { value: 'Hello' } });
    fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });

    expect(onSend).not.toHaveBeenCalled();
    expect(field).toHaveValue('Hello');
  });

  it('does not send whitespace', () => {
    const onSend = vi.fn();
    const field = composer(onSend);

    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('refuses a message longer than 2000 characters', () => {
    const onSend = vi.fn();
    const field = composer(onSend);

    fireEvent.change(field, {
      target: { value: 'a'.repeat(MESSAGE_TEXT_LIMIT + 1) },
    });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSend).not.toHaveBeenCalled();
    expect(
      screen.getByText('Messages can be up to 2000 characters.'),
    ).toBeInTheDocument();
  });

  it('saves an edited message and can cancel the edit', () => {
    const onSend = vi.fn();
    const onCancel = vi.fn();
    render(
      <MessageComposer
        channelName="general"
        editing
        editingPreview="Hello"
        defaultText="Hello"
        onSend={onSend}
        onCancel={onCancel}
      />,
    );

    const field = screen.getByLabelText('Edit message in #general');
    expect(screen.getByText('Editing')).toBeInTheDocument();
    expect(
      screen.getByText('Hello', { selector: 'blockquote' }),
    ).toBeInTheDocument();
    fireEvent.change(field, { target: { value: 'Hello team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSend).toHaveBeenCalledWith('Hello team', NO_FILES);
    expect(field).toHaveValue('Hello team');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole('button', { name: 'Add images' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Attach files' }),
    ).not.toBeInTheDocument();
  });

  describe('files', () => {
    const createObjectURL = vi.fn(() => 'blob:preview');
    const revokeObjectURL = vi.fn();

    beforeEach(() => {
      createObjectURL.mockClear();
      revokeObjectURL.mockClear();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
    });

    afterEach(() => {
      Reflect.deleteProperty(URL, 'createObjectURL');
      Reflect.deleteProperty(URL, 'revokeObjectURL');
    });

    it('opens the pickers from the icon buttons', () => {
      composer();
      const imageInput = screen.getByLabelText('Image files');
      const attachmentInput = screen.getByLabelText('Attachment files');
      const imageClick = vi.spyOn(imageInput, 'click');
      const attachmentClick = vi.spyOn(attachmentInput, 'click');

      fireEvent.click(screen.getByRole('button', { name: 'Add images' }));
      fireEvent.click(screen.getByRole('button', { name: 'Attach files' }));

      expect(imageClick).toHaveBeenCalledOnce();
      expect(attachmentClick).toHaveBeenCalledOnce();
      expect(imageInput).toHaveAttribute(
        'accept',
        expect.stringContaining('image/png'),
      );
      expect(attachmentInput).toHaveAttribute(
        'accept',
        expect.stringContaining('.pdf'),
      );
    });

    it('lists picked files above the field and removes them', () => {
      composer();

      pick('Image files', [file('cat.png', 'image/png', 2048)]);
      pick('Attachment files', [file('plan.pdf', 'application/pdf', 512)]);

      const list = screen.getByRole('list', { name: 'Files to send' });
      expect(list).toHaveTextContent('cat.png');
      expect(list).toHaveTextContent('2 KB · image/png');
      expect(list).toHaveTextContent('plan.pdf');
      expect(list).toHaveTextContent('512 B · application/pdf');
      expect(createObjectURL).toHaveBeenCalledOnce();

      fireEvent.click(screen.getByRole('button', { name: 'Remove cat.png' }));

      expect(screen.queryByText('cat.png')).not.toBeInTheDocument();
      expect(screen.getByText('plan.pdf')).toBeInTheDocument();
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    });

    it('sends files without text and clears them afterwards', async () => {
      const onSend = vi.fn();
      composer(onSend);
      const image = file('cat.png', 'image/png');
      const attachment = file('notes.txt', 'text/plain');

      pick('Image files', [image]);
      pick('Attachment files', [attachment]);
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      expect(onSend).toHaveBeenCalledWith('', {
        images: [image],
        attachments: [attachment],
      });
      await waitFor(() => {
        expect(
          screen.queryByRole('list', { name: 'Files to send' }),
        ).not.toBeInTheDocument();
      });
    });

    it('keeps the text and files when sending fails', async () => {
      const onSend = vi.fn().mockRejectedValue(new Error('nope'));
      const field = composer(onSend);

      fireEvent.change(field, { target: { value: 'Look' } });
      pick('Image files', [file('cat.png', 'image/png')]);
      fireEvent.keyDown(field, { key: 'Enter' });

      await waitFor(() => expect(onSend).toHaveBeenCalledOnce());
      expect(field).toHaveValue('Look');
      expect(screen.getByText('cat.png')).toBeInTheDocument();
    });

    it('refuses unsupported, oversized, and excess files', () => {
      composer();

      pick('Attachment files', [file('setup.exe', 'application/x-msdownload')]);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'setup.exe is not a supported file type.',
      );

      pick('Image files', [file('huge.png', 'image/png', 8 * 1024 * 1024 + 1)]);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'huge.png is larger than 8 MB.',
      );

      pick(
        'Image files',
        Array.from({ length: 11 }, (_, index) =>
          file(`${index}.png`, 'image/png'),
        ),
      );
      expect(screen.getByRole('alert')).toHaveTextContent(
        'A message can have up to 10 images.',
      );
      expect(screen.getAllByRole('listitem')).toHaveLength(10);
      expect(screen.queryByText('setup.exe')).not.toBeInTheDocument();
      expect(screen.queryByText('huge.png')).not.toBeInTheDocument();
    });

    it('does not send while there is neither text nor a file', () => {
      composer();

      expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
      pick('Attachment files', [file('plan.pdf', 'application/pdf')]);
      expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
    });
  });
});
