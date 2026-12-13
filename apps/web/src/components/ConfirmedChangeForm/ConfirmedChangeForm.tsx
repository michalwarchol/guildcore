import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useState } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import type { ConfirmedChange } from '../../api/users';
import type {
  changeEmailSchema,
  changeUsernameSchema,
  ConfirmedChangeValues,
} from '../../forms/schemas';
import { Button } from '../Button/Button';
import { FormAlert } from '../FormAlert/FormAlert';
import { TextInput } from '../TextInput/TextInput';
import styles from './ConfirmedChangeForm.module.scss';

const fieldOrder = ['value', 'currentPassword'] as const;

type ConfirmedChangeFormProps = {
  /** The API field name, used to read server validation errors. */
  field: 'email' | 'username';
  label: string;
  type?: 'email' | 'text';
  autoComplete: string;
  hint?: string;
  currentValue: string;
  schema: typeof changeEmailSchema | typeof changeUsernameSchema;
  conflictMessage: string;
  successMessage: string;
  submitLabel: string;
  pending?: boolean;
  onSubmit: (values: ConfirmedChange) => Promise<void>;
};

/** Changes one account field after confirming the current password. */
export function ConfirmedChangeForm({
  field,
  label,
  type = 'text',
  autoComplete,
  hint,
  currentValue,
  schema,
  conflictMessage,
  successMessage,
  submitLabel,
  pending = false,
  onSubmit,
}: ConfirmedChangeFormProps): React.JSX.Element {
  const valueId = useId();
  const passwordId = useId();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<ConfirmedChangeValues>({
    resolver: zodResolver(schema),
    defaultValues: { value: currentValue, currentPassword: '' },
  });

  useEffect(() => {
    reset({ value: currentValue, currentPassword: '' });
  }, [currentValue, reset]);

  const onInvalid = (formErrors: FieldErrors<ConfirmedChangeValues>): void => {
    const first = fieldOrder.find((name) => formErrors[name]);
    if (first) {
      setFocus(first);
    }
  };

  const submit = async (values: ConfirmedChangeValues): Promise<void> => {
    setSaved(false);
    if (values.value === currentValue) {
      setError('value', { message: `Enter a new ${label.toLowerCase()}.` });
      setFocus('value');
      return;
    }
    try {
      await onSubmit(values);
      setSaved(true);
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setError('root', { message: FORM_MESSAGES.unreachable });
        return;
      }
      if (error.fieldErrors.currentPassword) {
        setError('currentPassword', {
          message: 'Current password is incorrect.',
        });
        setFocus('currentPassword');
        return;
      }
      const fieldError = error.fieldErrors[field];
      if (error.status === 409 || fieldError) {
        setError('value', {
          message: error.status === 409 ? conflictMessage : fieldError,
        });
        setFocus('value');
        return;
      }
      setError('root', {
        message: error.formMessage ?? FORM_MESSAGES.unreachable,
      });
    }
  };

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        void handleSubmit(submit, onInvalid)(event);
      }}
    >
      {errors.root?.message ? (
        <FormAlert
          message={errors.root.message}
          focus={!fieldOrder.some((name) => errors[name])}
        />
      ) : null}
      <TextInput
        id={valueId}
        label={label}
        type={type}
        autoComplete={autoComplete}
        hint={hint}
        error={errors.value?.message}
        disabled={pending}
        {...register('value', { onChange: () => setSaved(false) })}
      />
      <TextInput
        id={passwordId}
        label="Current password"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        disabled={pending}
        {...register('currentPassword', { onChange: () => setSaved(false) })}
      />
      <div className={styles.actions}>
        {saved ? (
          <p className={styles.saved} role="status">
            {successMessage}
          </p>
        ) : null}
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
