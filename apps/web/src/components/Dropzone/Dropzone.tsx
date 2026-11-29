import { useState, type DragEvent } from 'react';
import styles from './Dropzone.module.scss';

type DropzoneProps = {
  id: string;
  label: string;
  accept: string;
  onFile: (file: File) => void;
  onClear?: () => void;
  fileName?: string | null;
  previewUrl?: string | null;
  hint?: string;
  error?: string;
  disabled?: boolean;
};

export function Dropzone({
  id,
  label,
  accept,
  onFile,
  onClear,
  fileName,
  previewUrl,
  hint,
  error,
  disabled = false,
}: DropzoneProps): React.JSX.Element {
  const [dragging, setDragging] = useState(false);
  const labelId = `${id}-label`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  function allowDrop(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault();
    if (!disabled) {
      setDragging(true);
    }
  }

  function onDragLeave(event: DragEvent<HTMLLabelElement>): void {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setDragging(false);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault();
    setDragging(false);
    if (disabled) {
      return;
    }
    const file = event.dataTransfer.files[0];
    if (file) {
      onFile(file);
    }
  }

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id} id={labelId}>
        {label}
      </label>
      <label
        className={[
          styles.zone,
          dragging ? styles.dragging : '',
          error ? styles.invalid : '',
          disabled ? styles.disabled : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onDragEnter={allowDrop}
        onDragOver={allowDrop}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {previewUrl ? (
          <img className={styles.preview} src={previewUrl} alt="" />
        ) : null}
        <span className={styles.prompt}>
          {fileName ?? 'Drop an image, or click to upload'}
        </span>
        <input
          id={id}
          className={styles.file}
          type="file"
          accept={accept}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) {
              onFile(file);
            }
          }}
        />
      </label>
      {fileName && onClear ? (
        <button
          type="button"
          className={styles.remove}
          onClick={onClear}
          disabled={disabled}
        >
          Remove image
        </button>
      ) : null}
      {hint ? (
        <p className={styles.hint} id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className={styles.error} id={errorId}>
          <span className={styles.marker} aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
