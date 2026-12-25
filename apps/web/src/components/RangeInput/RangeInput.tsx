import type { InputHTMLAttributes } from 'react';
import styles from './RangeInput.module.scss';

type RangeInputProps = {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Words the value, both on screen and for screen readers. */
  formatValue?: (value: number) => string;
  ref?: React.Ref<HTMLInputElement>;
} & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'id' | 'type' | 'value' | 'defaultValue' | 'onChange' | 'aria-valuetext'
>;

export function RangeInput({
  id,
  label,
  value,
  onChange,
  formatValue = String,
  ref,
  className,
  ...inputProps
}: RangeInputProps): React.JSX.Element {
  const valueText = formatValue(value);
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <div className={styles.text}>
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
        <span className={styles.value} aria-hidden="true">
          {valueText}
        </span>
      </div>
      <input
        {...inputProps}
        ref={ref}
        id={id}
        type="range"
        className={styles.input}
        value={value}
        aria-valuetext={valueText}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
    </div>
  );
}
