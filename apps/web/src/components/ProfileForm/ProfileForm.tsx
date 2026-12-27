import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import type { Guild } from '../../api/guilds';
import { applyApiError } from '../../forms/apply-api-error';
import {
  IMAGE_ACCEPT,
  IMAGE_HINT,
  imageFileError,
} from '../../forms/image-upload';
import { profileSchema, type ProfileValues } from '../../forms/schemas';
import { Button } from '../Button/Button';
import { Dropzone } from '../Dropzone/Dropzone';
import { FormAlert } from '../FormAlert/FormAlert';
import { TextInput } from '../TextInput/TextInput';
import { PrimaryGuildField } from './PrimaryGuildField';
import styles from './ProfileForm.module.scss';

const fieldOrder = ['displayName'] as const;

export type ProfileSubmit = {
  displayName: string;
  avatar: File | null;
  clearAvatar: boolean;
  /** Undefined when unchanged. */
  primaryGuildId: string | undefined;
};

type ProfileFormProps = {
  displayName: string;
  avatarUrl: string | null;
  primaryGuildId: string | null;
  /** Undefined until loaded. */
  guilds: Guild[] | undefined;
  guildsFailed?: boolean;
  pending?: boolean;
  onSubmit: (values: ProfileSubmit) => Promise<void>;
};

export function ProfileForm({
  displayName,
  avatarUrl,
  primaryGuildId,
  guilds,
  guildsFailed = false,
  pending = false,
  onSubmit,
}: ProfileFormProps): React.JSX.Element {
  const displayNameId = useId();
  const avatarId = useId();
  const [avatar, setAvatar] = useState<File | null>(null);
  const [cleared, setCleared] = useState(false);
  const [avatarError, setAvatarError] = useState<string | undefined>();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  /** The guild picked since the last save. */
  const [chosenGuildId, setChosenGuildId] = useState<string | undefined>();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName },
  });

  useEffect(() => {
    reset({ displayName });
    setAvatar(null);
    setCleared(false);
    setAvatarError(undefined);
  }, [avatarUrl, displayName, reset]);

  useEffect(() => {
    if (!avatar) {
      setPreviewUrl(cleared ? null : avatarUrl);
      return;
    }
    const url = URL.createObjectURL(avatar);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [avatar, avatarUrl, cleared]);

  function acceptAvatar(file: File): void {
    setSaved(false);
    const message = imageFileError(file);
    if (message) {
      setAvatar(null);
      setAvatarError(message);
      return;
    }
    setAvatarError(undefined);
    setCleared(false);
    setAvatar(file);
  }

  function clearAvatar(): void {
    setSaved(false);
    setAvatarError(undefined);
    if (avatar) {
      setAvatar(null);
      return;
    }
    setCleared(true);
  }

  const submit = async (values: ProfileValues): Promise<void> => {
    setSaved(false);
    if (avatarError) {
      document.getElementById(avatarId)?.focus();
      return;
    }
    try {
      await onSubmit({
        displayName: values.displayName,
        avatar,
        clearAvatar: cleared && !avatar,
        primaryGuildId:
          chosenGuildId === primaryGuildId ? undefined : chosenGuildId,
      });
      setChosenGuildId(undefined);
      setSaved(true);
    } catch (error) {
      if (error instanceof ApiError) {
        applyApiError(error, setError, setFocus, fieldOrder);
        return;
      }
      setError('root', { message: FORM_MESSAGES.unreachable });
    }
  };

  const showingStoredAvatar = !avatar && !cleared && Boolean(avatarUrl);

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        void handleSubmit(submit, () => setFocus('displayName'))(event);
      }}
    >
      {errors.root?.message ? (
        <FormAlert
          message={errors.root.message}
          focus={!errors.displayName && !avatarError}
        />
      ) : null}
      <TextInput
        id={displayNameId}
        label="Display name"
        autoComplete="nickname"
        hint="Shown to other members instead of your username."
        error={errors.displayName?.message}
        disabled={pending}
        {...register('displayName', { onChange: () => setSaved(false) })}
      />
      <Dropzone
        id={avatarId}
        label="Avatar"
        accept={IMAGE_ACCEPT}
        fileName={
          avatar?.name ?? (showingStoredAvatar ? 'Current avatar' : undefined)
        }
        previewUrl={previewUrl}
        onFile={acceptAvatar}
        onClear={clearAvatar}
        error={avatarError}
        hint={IMAGE_HINT}
        disabled={pending}
      />
      <PrimaryGuildField
        guilds={guilds}
        failed={guildsFailed}
        value={chosenGuildId ?? primaryGuildId}
        disabled={pending}
        onChange={(guildId) => {
          setSaved(false);
          setChosenGuildId(guildId);
        }}
      />
      <div className={styles.actions}>
        {saved ? (
          <p className={styles.saved} role="status">
            Profile saved.
          </p>
        ) : null}
        <Button type="submit" disabled={pending} aria-busy={pending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}
