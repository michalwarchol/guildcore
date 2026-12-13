import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import type { ChangePasswordInput } from '../../api/auth';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import {
  changePasswordSchema,
  type ChangePasswordValues,
} from '../../forms/schemas';
import { Button } from '../Button/Button';
import { FormAlert } from '../FormAlert/FormAlert';
import { TextInput } from '../TextInput/TextInput';
import styles from './ChangePasswordForm.module.scss';

const fieldOrder = [
  'currentPassword',
  'newPassword',
  'confirmPassword',
] as const;

const emptyValues: ChangePasswordValues = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

type ChangePasswordFormProps = {
  pending?: boolean;
  onSubmit: (values: ChangePasswordInput) => Promise<void>;
};

export function ChangePasswordForm({
  pending = false,
  onSubmit,
}: ChangePasswordFormProps): React.JSX.Element {
  const currentId = useId();
  const newId = useId();
  const confirmId = useId();
  const [changed, setChanged] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: emptyValues,
  });

  const onInvalid = (formErrors: FieldErrors<ChangePasswordValues>): void => {
    const first = fieldOrder.find((field) => formErrors[field]);
    if (first) {
      setFocus(first);
    }
  };

  const submit = async (values: ChangePasswordValues): Promise<void> => {
    setChanged(false);
    try {
      await onSubmit({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      reset(emptyValues);
      setChanged(true);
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
      if (error.fieldErrors.newPassword) {
        setError('newPassword', {
          message: 'Choose a different password of 8–128 characters.',
        });
        setFocus('newPassword');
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
          focus={!fieldOrder.some((field) => errors[field])}
        />
      ) : null}
      <TextInput
        id={currentId}
        label="Current password"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        disabled={pending}
        {...register('currentPassword', { onChange: () => setChanged(false) })}
      />
      <TextInput
        id={newId}
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="8–128 characters."
        error={errors.newPassword?.message}
        disabled={pending}
        {...register('newPassword', { onChange: () => setChanged(false) })}
      />
      <TextInput
        id={confirmId}
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        disabled={pending}
        {...register('confirmPassword', { onChange: () => setChanged(false) })}
      />
      <div className={styles.actions}>
        {changed ? (
          <p className={styles.saved} role="status">
            Password changed. Other devices were signed out.
          </p>
        ) : null}
        <Button type="submit" disabled={pending} aria-busy={pending}>
          Change password
        </Button>
      </div>
    </form>
  );
}
