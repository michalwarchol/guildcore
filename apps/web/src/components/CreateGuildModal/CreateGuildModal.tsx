import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { useCreateGuild, type Guild } from '../../api/guilds';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { Dropzone } from '../Dropzone/Dropzone';
import { FormAlert } from '../FormAlert/FormAlert';
import { Textarea } from '../Textarea/Textarea';
import { TextInput } from '../TextInput/TextInput';
import { applyApiError } from '../../forms/apply-api-error';
import { createGuildSchema, type CreateGuildValues } from '../../forms/schemas';
import styles from './CreateGuildModal.module.scss';

const ICON_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_ICON_BYTES = 2 * 1024 * 1024;
const ICON_ACCEPT = ICON_TYPES.join(',');
const fieldOrder = ['name', 'description'] as const;

type CreateGuildModalProps = {
  open: boolean;
  onClose: () => void;
  onCreated: (guild: Guild) => void;
};

export function CreateGuildModal({
  open,
  onClose,
  onCreated,
}: CreateGuildModalProps): React.JSX.Element {
  const titleId = useId();
  const nameId = useId();
  const descriptionId = useId();
  const iconId = useId();
  const openRef = useRef(open);
  const [icon, setIcon] = useState<File | null>(null);
  const [iconError, setIconError] = useState<string | undefined>();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const createGuild = useCreateGuild();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<CreateGuildValues>({
    resolver: zodResolver(createGuildSchema),
    defaultValues: { name: '', description: '' },
  });

  openRef.current = open;

  useEffect(() => {
    if (open) {
      return;
    }
    reset({ name: '', description: '' });
    setIcon(null);
    setIconError(undefined);
  }, [open, reset]);

  useEffect(() => {
    if (!icon) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(icon);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [icon]);

  function acceptIcon(file: File): void {
    const message = guildIconError(file);
    if (message) {
      setIcon(null);
      setIconError(message);
      return;
    }
    setIconError(undefined);
    setIcon(file);
  }

  const onInvalid = (formErrors: FieldErrors<CreateGuildValues>): void => {
    const first = fieldOrder.find((name) => formErrors[name]);
    if (first) {
      setFocus(first);
    }
  };

  const onSubmit = async (values: CreateGuildValues): Promise<void> => {
    if (iconError) {
      document.getElementById(iconId)?.focus();
      return;
    }
    const description = values.description.trim();
    try {
      const guild = await createGuild.mutateAsync({
        name: values.name.trim(),
        ...(description ? { description } : {}),
        icon,
      });
      onCreated(guild);
    } catch (error) {
      if (!openRef.current) {
        return;
      }
      if (error instanceof ApiError) {
        applyApiError(error, setError, setFocus, fieldOrder);
        return;
      }
      setError('root', { message: FORM_MESSAGES.unreachable });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create a guild"
      titleId={titleId}
    >
      <form
        className={styles.form}
        aria-labelledby={titleId}
        noValidate
        onSubmit={(event) => {
          void handleSubmit(onSubmit, onInvalid)(event);
        }}
      >
        {errors.root?.message ? (
          <FormAlert
            message={errors.root.message}
            focus={!fieldOrder.some((name) => errors[name]) && !iconError}
          />
        ) : null}
        <TextInput
          id={nameId}
          label="Guild name"
          autoComplete="off"
          error={errors.name?.message}
          disabled={createGuild.isPending}
          {...register('name')}
        />
        <Textarea
          id={descriptionId}
          label="Description"
          lines={4}
          autoComplete="off"
          hint="Optional."
          error={errors.description?.message}
          disabled={createGuild.isPending}
          {...register('description')}
        />
        <Dropzone
          id={iconId}
          label="Guild icon"
          accept={ICON_ACCEPT}
          fileName={icon?.name}
          previewUrl={previewUrl}
          onFile={acceptIcon}
          onClear={() => {
            setIcon(null);
            setIconError(undefined);
          }}
          error={iconError}
          hint="JPEG, PNG, WebP, or GIF up to 2 MB."
          disabled={createGuild.isPending}
        />
        <div className={styles.actions}>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={createGuild.isPending}
            aria-busy={createGuild.isPending}
          >
            Create guild
          </Button>
        </div>
      </form>
    </Dialog>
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
