import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGE_TEXT_LIMIT } from '../../api/messages';
import { MessageComposer } from './MessageComposer';

const NO_FILES = { images: [], attachments: [] };

const CONTENT: Record<string, BlobPart> = {
  'image/png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'application/pdf': '%PDF-1.4\n',
  'text/plain': 'name,score\nada,9\n',
};

function file(
  name: string,
  type: string,
  size = 100,
  content: BlobPart = CONTENT[type] ?? 'x',
): File {
  const created = new File([content], name, { type });
  Object.defineProperty(created, 'size', { value: size });
  return created;
}

async function pick(
  label: 'Image files' | 'Attachment files',
  files: File[],
): Promise<void> {
  await act(async () => {
    fireEvent.change(screen.getByLabelText(label), { target: { files } });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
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

  it('shows icon-only actions on the same row as the field', () => {
    const { rerender } = render(
      <MessageComposer channelName="general" onSend={vi.fn()} />,
    );
    const row = screen.getByLabelText('Message #general').parentElement;
    const send = screen.getByRole('button', { name: 'Send' });
    expect(row).toContainElement(send);
    expect(send).toHaveAttribute('type', 'submit');
    expect(send.textContent).toBe('');
    expect(
      screen.queryByRole('button', { name: 'Cancel' }),
    ).not.toBeInTheDocument();

    rerender(
      <MessageComposer
        channelName="general"
        editing
        onSend={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    for (const name of ['Cancel', 'Save']) {
      const button = screen.getByRole('button', { name });
      expect(row).toContainElement(button);
      expect(button.textContent).toBe('');
    }
  });

  it('offers event creation only when it is wired up and not editing', () => {
    const onCreateEvent = vi.fn();
    const { rerender } = render(
      <MessageComposer channelName="general" onSend={vi.fn()} />,
    );
    expect(
      screen.queryByRole('button', { name: 'Create event' }),
    ).not.toBeInTheDocument();

    rerender(
      <MessageComposer
        channelName="general"
        onSend={vi.fn()}
        onCreateEvent={onCreateEvent}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
    expect(onCreateEvent).toHaveBeenCalledOnce();

    rerender(
      <MessageComposer
        channelName="general"
        onSend={vi.fn()}
        onCreateEvent={onCreateEvent}
        sending
      />,
    );
    expect(screen.getByRole('button', { name: 'Create event' })).toBeDisabled();

    rerender(
      <MessageComposer
        channelName="general"
        onSend={vi.fn()}
        onCreateEvent={onCreateEvent}
        editing
      />,
    );
    expect(
      screen.queryByRole('button', { name: 'Create event' }),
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

    it('lists picked files above the field and removes them', async () => {
      composer();

      await pick('Image files', [file('cat.png', 'image/png', 2048)]);
      await pick('Attachment files', [
        file('plan.pdf', 'application/pdf', 512),
      ]);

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

      await pick('Image files', [image]);
      await pick('Attachment files', [attachment]);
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
      await pick('Image files', [file('cat.png', 'image/png')]);
      fireEvent.keyDown(field, { key: 'Enter' });

      await waitFor(() => expect(onSend).toHaveBeenCalledOnce());
      expect(field).toHaveValue('Look');
      expect(screen.getByText('cat.png')).toBeInTheDocument();
    });

    it('refuses unsupported, oversized, and excess files', async () => {
      composer();

      await pick('Attachment files', [
        file('setup.exe', 'application/x-msdownload'),
      ]);
      expect(screen.getByRole('alert')).toHaveTextContent(
        "setup.exe isn't a supported file. Use PDF, ZIP, Office documents, UTF-8 text or images.",
      );

      await pick('Image files', [
        file('huge.png', 'image/png', 8 * 1024 * 1024 + 1),
      ]);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'huge.png is larger than 8 MB.',
      );

      await pick(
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

    it('checks what a file contains, not just its name', async () => {
      composer();

      await pick('Attachment files', [
        file(
          'scores.csv',
          'text/csv',
          100,
          new Uint8Array([0x5a, 0x6f, 0xe9, 0x2c, 0x39, 0x0a]),
        ),
      ]);
      expect(screen.getByRole('alert')).toHaveTextContent(
        "scores.csv isn't UTF-8 text. Save it as UTF-8 and try again.",
      );

      await pick('Image files', [
        file('scan.png', 'image/png', 100, '%PDF-1.4\n'),
      ]);
      expect(screen.getByRole('alert')).toHaveTextContent(
        "scan.png isn't a supported image. Use JPEG, PNG, WebP or GIF.",
      );
      expect(
        screen.queryByRole('list', { name: 'Files to send' }),
      ).not.toBeInTheDocument();
    });

    it('names the first refused file and counts the rest', async () => {
      composer();

      await pick('Image files', [
        file('a.png', 'image/png', 100, 'nope'),
        file('ok.png', 'image/png'),
        file('b.png', 'image/png', 100, 'nope'),
      ]);

      expect(screen.getByRole('alert')).toHaveTextContent(
        "a.png isn't a supported image. Use JPEG, PNG, WebP or GIF. (and 1 more)",
      );
      expect(screen.getByText('ok.png')).toBeInTheDocument();
    });

    it('does not send while there is neither text nor a file', async () => {
      composer();

      expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
      await pick('Attachment files', [file('plan.pdf', 'application/pdf')]);
      expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();
    });
  });

  describe('mentions', () => {
    const members = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        username: 'ada',
        displayName: 'Ada Lovelace',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        username: 'adam_l',
        displayName: 'Adam Lin',
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        username: 'grace',
        displayName: 'Grace Hopper',
      },
    ];

    function type(field: HTMLTextAreaElement, value: string): void {
      fireEvent.change(field, { target: { value } });
      field.setSelectionRange(value.length, value.length);
      fireEvent.select(field);
    }

    it('suggests members after @ and picks one with the keyboard', async () => {
      const onSend = vi.fn();
      render(
        <MessageComposer
          channelName="general"
          members={members}
          onSend={onSend}
        />,
      );
      const field = screen.getByLabelText(
        'Message #general',
      ) as HTMLTextAreaElement;

      type(field, 'hi @ad');
      const list = screen.getByRole('listbox', { name: 'Members to mention' });
      const options = screen.getAllByRole('option');
      expect(options.map((option) => option.textContent)).toEqual([
        expect.stringContaining('Ada Lovelace'),
        expect.stringContaining('Adam Lin'),
      ]);
      expect(options[0]).toHaveAttribute('aria-selected', 'true');
      expect(field).toHaveAttribute('aria-expanded', 'true');
      expect(field).toHaveAttribute('aria-controls', list.id);
      expect(field).toHaveAttribute('aria-activedescendant', options[0].id);

      fireEvent.keyDown(field, { key: 'ArrowDown' });
      expect(screen.getAllByRole('option')[1]).toHaveAttribute(
        'aria-selected',
        'true',
      );

      // Enter picks the member instead of sending.
      fireEvent.keyDown(field, { key: 'Enter' });
      expect(onSend).not.toHaveBeenCalled();
      expect(field.value).toBe('hi @adam_l ');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

      fireEvent.keyDown(field, { key: 'Enter' });
      await waitFor(() =>
        expect(onSend).toHaveBeenCalledWith(`hi <@${members[1].id}>`, NO_FILES),
      );
    });

    it('picks with the pointer and sends hand-typed handles too', async () => {
      const onSend = vi.fn();
      render(
        <MessageComposer
          channelName="general"
          members={members}
          onSend={onSend}
        />,
      );
      const field = screen.getByLabelText(
        'Message #general',
      ) as HTMLTextAreaElement;

      type(field, '@gr');
      fireEvent.click(screen.getByRole('option', { name: /Grace Hopper/ }));
      expect(field.value).toBe('@grace ');

      type(field, '@grace ping @ada and @nobody');
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await waitFor(() =>
        expect(onSend).toHaveBeenCalledWith(
          `<@${members[2].id}> ping <@${members[0].id}> and @nobody`,
          NO_FILES,
        ),
      );
    });

    it('closes the list with Escape until the handle changes', () => {
      render(
        <MessageComposer
          channelName="general"
          members={members}
          onSend={vi.fn()}
        />,
      );
      const field = screen.getByLabelText(
        'Message #general',
      ) as HTMLTextAreaElement;

      type(field, '@a');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      fireEvent.keyDown(field, { key: 'Escape' });
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(field).toHaveAttribute('aria-expanded', 'false');

      type(field, 'done. @g');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    it('offers nothing without members', () => {
      render(<MessageComposer channelName="general" onSend={vi.fn()} />);
      const field = screen.getByLabelText(
        'Message #general',
      ) as HTMLTextAreaElement;
      type(field, '@ad');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(field).not.toHaveAttribute('aria-expanded');
    });
  });
});
