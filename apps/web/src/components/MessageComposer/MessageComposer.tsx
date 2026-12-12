import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  ATTACHMENT_ACCEPT,
  IMAGE_ACCEPT,
  MESSAGE_TEXT_LIMIT,
  type MessageFiles,
} from '../../api/messages';
import { useObjectUrl } from '../../use-object-url';
import { Button } from '../Button/Button';
import { FileCard } from '../FileCard/FileCard';
import { IconButton } from '../IconButton/IconButton';
import { Icons } from '../Icons/Icons';
import {
  addComposerFiles,
  inspectComposerFiles,
  splitComposerFiles,
  type ComposerFile,
  type ComposerFileKind,
} from './composer-files';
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
  /** Shows a "Create event" button that calls this. */
  onCreateEvent?: () => void;
  onSend: (text: string, files: MessageFiles) => void | Promise<void>;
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
  onCreateEvent,
  onSend,
}: MessageComposerProps): React.JSX.Element {
  const fieldId = useId();
  const imageInput = useRef<HTMLInputElement>(null);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultText);
  const [files, setFilesState] = useState<ComposerFile[]>([]);
  const filesRef = useRef(files);
  function setFiles(next: ComposerFile[]): void {
    filesRef.current = next;
    setFilesState(next);
  }
  const [fileError, setFileError] = useState<string | null>(null);
  const value = controlledValue ?? uncontrolledValue;
  function setValue(next: string): void {
    if (controlledValue !== undefined) {
      onValueChange?.(next);
      return;
    }
    setUncontrolledValue(next);
  }
  const attached = editing ? [] : files;
  const tooLong = value.length > MESSAGE_TEXT_LIMIT;
  const hasContent = value.trim().length > 0 || attached.length > 0;
  const canSend = hasContent && !tooLong && !sending;

  async function submit(): Promise<void> {
    const text = value.trim();
    if (!canSend) {
      return;
    }
    try {
      await onSend(text, splitComposerFiles(attached));
      if (!editing) {
        setValue('');
        setFiles([]);
        setFileError(null);
      }
    } catch {
      // Keep the draft and files so a failed send can be retried.
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== 'Enter' || event.shiftKey) {
      return;
    }
    event.preventDefault();
    void submit();
  }

  function pick(kind: ComposerFileKind) {
    return async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const picked = Array.from(event.target.files ?? []);
      event.target.value = '';
      if (picked.length === 0) {
        return;
      }
      const inspected = await inspectComposerFiles(picked, kind);
      const result = addComposerFiles(filesRef.current, inspected, kind);
      setFiles(result.files);
      setFileError(result.error);
    };
  }

  function remove(id: string): void {
    setFiles(filesRef.current.filter((item) => item.id !== id));
    setFileError(null);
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
      {attached.length > 0 ? (
        <ul className={styles.files} aria-label="Files to send">
          {attached.map((item) => (
            <li key={item.id}>
              <PendingFile
                item={item}
                disabled={sending}
                onRemove={() => remove(item.id)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <label className={styles.label} htmlFor={fieldId}>
        {editing
          ? `Edit message in #${channelName}`
          : `Message #${channelName}`}
      </label>
      <div className={styles.field}>
        {editing ? null : (
          <div className={styles.tools}>
            <IconButton
              icon={Icons.Image}
              variant="outline"
              aria-label="Add images"
              disabled={sending}
              onClick={() => imageInput.current?.click()}
            />
            <IconButton
              icon={Icons.Paperclip}
              variant="outline"
              aria-label="Attach files"
              disabled={sending}
              onClick={() => attachmentInput.current?.click()}
            />
            {onCreateEvent ? (
              <IconButton
                icon={Icons.Calendar}
                variant="outline"
                aria-label="Create event"
                disabled={sending}
                onClick={onCreateEvent}
              />
            ) : null}
            <input
              ref={imageInput}
              className={styles.fileInput}
              type="file"
              accept={IMAGE_ACCEPT}
              multiple
              tabIndex={-1}
              aria-label="Image files"
              onChange={(event) => void pick('image')(event)}
            />
            <input
              ref={attachmentInput}
              className={styles.fileInput}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              multiple
              tabIndex={-1}
              aria-label="Attachment files"
              onChange={(event) => void pick('attachment')(event)}
            />
          </div>
        )}
        <textarea
          id={fieldId}
          className={[styles.input, tooLong ? styles.invalid : '']
            .filter(Boolean)
            .join(' ')}
          rows={1}
          value={value}
          aria-invalid={tooLong || error ? true : undefined}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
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
      {fileError && !editing ? (
        <p className={styles.error} role="alert">
          {fileError}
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

function PendingFile({
  item,
  disabled,
  onRemove,
}: {
  item: ComposerFile;
  disabled: boolean;
  onRemove: () => void;
}): React.JSX.Element {
  const previewUrl = useObjectUrl(item.kind === 'image' ? item.file : null);
  return (
    <FileCard
      name={item.file.name}
      size={item.file.size}
      contentType={item.file.type}
      previewUrl={previewUrl}
      disabled={disabled}
      onRemove={onRemove}
    />
  );
}
