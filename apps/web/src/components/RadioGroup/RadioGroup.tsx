import { useId } from 'react';
import styles from './RadioGroup.module.scss';

export type RadioOption<T extends string> = {
  value: T;
  label: string;
  description?: string;
};

type RadioGroupProps<T extends string> = {
  legend: string;
  options: ReadonlyArray<RadioOption<T>>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
};

export function RadioGroup<T extends string>({
  legend,
  options,
  value,
  onChange,
  disabled,
}: RadioGroupProps<T>): React.JSX.Element {
  const id = useId();
  return (
    <fieldset className={styles.group} disabled={disabled}>
      <legend className={styles.legend}>{legend}</legend>
      {options.map((option) => {
        const optionId = `${id}-${option.value}`;
        const descriptionId = option.description
          ? `${optionId}-description`
          : undefined;
        return (
          <div key={option.value} className={styles.option}>
            <input
              id={optionId}
              type="radio"
              name={id}
              className={styles.input}
              value={option.value}
              checked={option.value === value}
              aria-describedby={descriptionId}
              onChange={() => onChange(option.value)}
            />
            <span className={styles.circle} aria-hidden="true" />
            <span className={styles.text}>
              <label className={styles.label} htmlFor={optionId}>
                {option.label}
              </label>
              {option.description ? (
                <span className={styles.description} id={descriptionId}>
                  {option.description}
                </span>
              ) : null}
            </span>
          </div>
        );
      })}
    </fieldset>
  );
}
