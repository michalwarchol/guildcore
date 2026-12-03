import { useId, useState, type KeyboardEvent } from 'react';
import { MESSAGE_TEXT_LIMIT } from '../../api/messages';
import { Button } from '../Button/Button';
import styles from './MessageComposer.module.scss';

export type MessageComposerProps = {
  channelName: string;
  sending?: boolean;
  error?: string | null;
  defaultText?: string;
  onSend: (text: string) => void | Promise<void>;
};

export function MessageComposer({
  channelName,
  sending = false,
  error = null,
  defaultText = '',
  onSend,
}: MessageComposerProps): React.JSX.Element {
  const fieldId = useId();
  const [value, setValue] = useState(defaultText);
  const tooLong = value.length > MESSAGE_TEXT_LIMIT;
  const canSend = value.trim().length > 0 && !tooLong && !sending;

  async function submit(): Promise<void> {
    const text = value.trim();
    if (text.length === 0 || text.length > MESSAGE_TEXT_LIMIT || sending) {
      return;
    }
    try {
      await onSend(text);
      setValue('');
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
      <label className={styles.label} htmlFor={fieldId}>
        Message #{channelName}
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
        <Button type="submit" disabled={!canSend}>
          Send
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
