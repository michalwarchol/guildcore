import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MESSAGE_TEXT_LIMIT } from '../../api/messages';
import { MessageComposer } from './MessageComposer';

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

    expect(onSend).toHaveBeenCalledWith('Hello');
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
    expect(onSend).toHaveBeenCalledWith('Hello team');
    expect(field).toHaveValue('Hello team');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
