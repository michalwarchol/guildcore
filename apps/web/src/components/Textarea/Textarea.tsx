import type { TextareaHTMLAttributes } from 'react';
import styles from './Textarea.module.scss';

type TextareaProps = {
  id: string;
  label: string;
  lines: number;
  hint?: string;
  error?: string;
  ref?: React.Ref<HTMLTextAreaElement>;
} & Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'id' | 'rows' | 'aria-invalid' | 'aria-describedby'
>;

export function Textarea({
  id,
  label,
  lines,
  hint,
  error,
  ref,
  className,
  ...textareaProps
}: TextareaProps): React.JSX.Element {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <textarea
        {...textareaProps}
        ref={ref}
        id={id}
        rows={lines}
        className={[styles.input, error ? styles.invalid : '', className]
          .filter(Boolean)
          .join(' ')}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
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
