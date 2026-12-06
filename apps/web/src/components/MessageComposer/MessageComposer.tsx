import { useId, useState, type KeyboardEvent } from 'react';
import { MESSAGE_TEXT_LIMIT } from '../../api/messages';
import { Button } from '../Button/Button';
import styles from './MessageComposer.module.scss';

export type MessageComposerProps = {
  channelName: string;
  sending?: boolean;
  error?: string | null;
  defaultText?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  editing?: boolean;
  editingPreview?: string;
  onCancel?: () => void;
  onSend: (text: string) => void | Promise<void>;
};

export function MessageComposer({
  channelName,
  sending = false,
  error = null,
  defaultText = '',
  value: controlledValue,
  onValueChange,
  editing = false,
  editingPreview,
  onCancel,
  onSend,
}: MessageComposerProps): React.JSX.Element {
  const fieldId = useId();
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultText);
  const value = controlledValue ?? uncontrolledValue;
  function setValue(next: string): void {
    if (controlledValue !== undefined) {
      onValueChange?.(next);
      return;
    }
    setUncontrolledValue(next);
  }
  const tooLong = value.length > MESSAGE_TEXT_LIMIT;
  const canSend = value.trim().length > 0 && !tooLong && !sending;

  async function submit(): Promise<void> {
    const text = value.trim();
    if (text.length === 0 || text.length > MESSAGE_TEXT_LIMIT || sending) {
      return;
    }
    try {
      await onSend(text);
      if (!editing) {
        setValue('');
      }
    } catch {
      // Keep the draft so a failed send can be retried with the same text.
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== 'Enter' || event.shiftKey) {
      return;
    }
    event.preventDefault();
    void submit();
  }

  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {editing ? (
        <div className={styles.editing}>
          <p className={styles.editingLabel}>Editing</p>
          {editingPreview ? (
            <blockquote className={styles.editingQuote}>
              {editingPreview}
            </blockquote>
          ) : null}
        </div>
      ) : null}
      <label className={styles.label} htmlFor={fieldId}>
        {editing
          ? `Edit message in #${channelName}`
          : `Message #${channelName}`}
      </label>
      <textarea
        id={fieldId}
        className={[styles.input, tooLong ? styles.invalid : '']
          .filter(Boolean)
          .join(' ')}
        rows={2}
        value={value}
        aria-invalid={tooLong || error ? true : undefined}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className={styles.actions}>
        {editing && onCancel ? (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={sending}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={!canSend}>
          {editing ? 'Save' : 'Send'}
        </Button>
      </div>
      {tooLong ? (
        <p className={styles.error} role="alert">
          Messages can be up to 2000 characters.
        </p>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
