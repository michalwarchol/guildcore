import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { useCreateSection } from '../../api/channels';
import { applyApiError } from '../../forms/apply-api-error';
import {
  createSectionSchema,
  type CreateSectionValues,
} from '../../forms/schemas';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { FormAlert } from '../FormAlert/FormAlert';
import { TextInput } from '../TextInput/TextInput';
import styles from './CreateSectionDialog.module.scss';

type CreateSectionDialogProps = {
  guildId: string;
  open: boolean;
  onClose: () => void;
};

export function CreateSectionDialog({
  guildId,
  open,
  onClose,
}: CreateSectionDialogProps): React.JSX.Element {
  const titleId = useId();
  const nameId = useId();
  const openRef = useRef(open);
  const createSection = useCreateSection(guildId);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<CreateSectionValues>({
    resolver: zodResolver(createSectionSchema),
    defaultValues: { name: '' },
  });

  openRef.current = open;

  useEffect(() => {
    if (open) {
      return;
    }
    reset({ name: '' });
  }, [open, reset]);

  const onInvalid = (formErrors: FieldErrors<CreateSectionValues>): void => {
    if (formErrors.name) {
      setFocus('name');
    }
  };

  const onSubmit = async (values: CreateSectionValues): Promise<void> => {
    try {
      await createSection.mutateAsync(values.name.trim());
      onClose();
    } catch (error) {
      if (!openRef.current) {
        return;
      }
      if (error instanceof ApiError) {
        applyApiError(error, setError, setFocus, ['name']);
        return;
      }
      setError('root', { message: FORM_MESSAGES.unreachable });
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="New section" titleId={titleId}>
      <form
        className={styles.form}
        aria-labelledby={titleId}
        noValidate
        onSubmit={(event) => {
          void handleSubmit(onSubmit, onInvalid)(event);
        }}
      >
        {errors.root?.message ? (
          <FormAlert message={errors.root.message} focus={!errors.name} />
        ) : null}
        <TextInput
          id={nameId}
          label="Section name"
          autoComplete="off"
          error={errors.name?.message}
          disabled={createSection.isPending}
          {...register('name')}
        />
        <div className={styles.actions}>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={createSection.isPending}
            aria-busy={createSection.isPending}
          >
            Create section
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
