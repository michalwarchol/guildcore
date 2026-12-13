import type { InputHTMLAttributes } from 'react';
import styles from './Checkbox.module.scss';

type CheckboxProps = {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  ref?: React.Ref<HTMLInputElement>;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'id' | 'type' | 'checked' | 'onChange' | 'aria-describedby'
>;

export function Checkbox({
  id,
  label,
  description,
  checked,
  onChange,
  ref,
  className,
  ...inputProps
}: CheckboxProps): React.JSX.Element {
  const descriptionId = description ? `${id}-description` : undefined;
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <input
        {...inputProps}
        ref={ref}
        id={id}
        type="checkbox"
        className={styles.input}
        checked={checked}
        aria-describedby={descriptionId}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className={styles.box} aria-hidden="true">
        <svg viewBox="0 0 16 16" focusable="false">
          <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
        </svg>
      </span>
      <span className={styles.text}>
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
        {description ? (
          <span className={styles.description} id={descriptionId}>
            {description}
          </span>
        ) : null}
      </span>
    </div>
  );
}
