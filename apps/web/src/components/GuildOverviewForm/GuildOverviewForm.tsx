import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useState } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { applyApiError } from '../../forms/apply-api-error';
import { createGuildSchema, type CreateGuildValues } from '../../forms/schemas';
import { Button } from '../Button/Button';
import { Dropzone } from '../Dropzone/Dropzone';
import { FormAlert } from '../FormAlert/FormAlert';
import { Textarea } from '../Textarea/Textarea';
import { TextInput } from '../TextInput/TextInput';
import styles from './GuildOverviewForm.module.scss';

const ICON_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_ICON_BYTES = 2 * 1024 * 1024;
const ICON_ACCEPT = ICON_TYPES.join(',');
const fieldOrder = ['name', 'description'] as const;

export type GuildOverviewSubmit = {
  name: string;
  description: string;
  icon: File | null;
  clearIcon: boolean;
};

type GuildOverviewFormProps = {
  name: string;
  description: string | null;
  iconUrl: string | null;
  canEdit: boolean;
  pending?: boolean;
  onSubmit: (values: GuildOverviewSubmit) => Promise<void>;
};

export function GuildOverviewForm({
  name,
  description,
  iconUrl,
  canEdit,
  pending = false,
  onSubmit,
}: GuildOverviewFormProps): React.JSX.Element {
  const nameId = useId();
  const descriptionId = useId();
  const iconId = useId();
  const [icon, setIcon] = useState<File | null>(null);
  const [cleared, setCleared] = useState(false);
  const [iconError, setIconError] = useState<string | undefined>();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<CreateGuildValues>({
    resolver: zodResolver(createGuildSchema),
    defaultValues: { name, description: description ?? '' },
  });

  useEffect(() => {
    reset({ name, description: description ?? '' });
    setIcon(null);
    setCleared(false);
    setIconError(undefined);
  }, [description, iconUrl, name, reset]);

  useEffect(() => {
    if (!icon) {
      setPreviewUrl(cleared ? null : iconUrl);
      return;
    }
    const url = URL.createObjectURL(icon);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [cleared, icon, iconUrl]);

  function acceptIcon(file: File): void {
    const message = guildIconError(file);
    if (message) {
      setIcon(null);
      setIconError(message);
      return;
    }
    setIconError(undefined);
    setCleared(false);
    setIcon(file);
  }

  function clearIcon(): void {
    setIconError(undefined);
    if (icon) {
      setIcon(null);
      return;
    }
    setCleared(true);
  }

  const onInvalid = (formErrors: FieldErrors<CreateGuildValues>): void => {
    const first = fieldOrder.find((field) => formErrors[field]);
    if (first) {
      setFocus(first);
    }
  };

  const submit = async (values: CreateGuildValues): Promise<void> => {
    if (!canEdit) {
      return;
    }
    if (iconError) {
      document.getElementById(iconId)?.focus();
      return;
    }
    try {
      await onSubmit({
        name: values.name,
        description: values.description,
        icon,
        clearIcon: cleared && !icon,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 403) {
          setError('root', {
            message: 'You do not have permission to update this server.',
          });
          return;
        }
        applyApiError(error, setError, setFocus, fieldOrder);
        return;
      }
      setError('root', { message: FORM_MESSAGES.unreachable });
    }
  };

  const showingStoredIcon = !icon && !cleared && Boolean(iconUrl);
  const disabled = !canEdit || pending;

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
          focus={!fieldOrder.some((field) => errors[field]) && !iconError}
        />
      ) : null}
      <TextInput
        id={nameId}
        label="Guild name"
        autoComplete="off"
        error={errors.name?.message}
        disabled={disabled}
        {...register('name')}
      />
      <Textarea
        id={descriptionId}
        label="Description"
        lines={4}
        autoComplete="off"
        hint="Optional."
        error={errors.description?.message}
        disabled={disabled}
        {...register('description')}
      />
      <Dropzone
        id={iconId}
        label="Guild icon"
        accept={ICON_ACCEPT}
        fileName={
          icon?.name ?? (showingStoredIcon ? 'Current icon' : undefined)
        }
        previewUrl={previewUrl}
        onFile={acceptIcon}
        onClear={canEdit ? clearIcon : undefined}
        error={iconError}
        hint="JPEG, PNG, WebP, or GIF up to 2 MB."
        disabled={disabled}
      />
      {canEdit ? (
        <div className={styles.actions}>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            Save changes
          </Button>
        </div>
      ) : null}
    </form>
  );
}

function guildIconError(file: File): string | undefined {
  if (!ICON_TYPES.includes(file.type)) {
    return 'Use a JPEG, PNG, WebP, or GIF image.';
  }
  if (file.size > MAX_ICON_BYTES) {
    return 'Image must be 2 MB or smaller.';
  }
  return undefined;
}
