import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { useCreateChannel } from '../../api/channels';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { useGameTags } from '../../api/game-tags';
import { gameIcons } from '../../assets/games/icons';
import { applyApiError } from '../../forms/apply-api-error';
import {
  createChannelSchema,
  type CreateChannelValues,
} from '../../forms/schemas';
import { Button } from '../Button/Button';
import { Dialog } from '../Dialog/Dialog';
import { EmojiSelect } from '../EmojiSelect/EmojiSelect';
import { FormAlert } from '../FormAlert/FormAlert';
import { Icon } from '../Icons/Icon';
import { Icons } from '../Icons/Icons';
import { Select, type SelectOption } from '../Select/Select';
import { TextInput } from '../TextInput/TextInput';
import styles from './CreateChannelModal.module.scss';

const fieldOrder = ['name', 'type', 'emoji', 'gameTag'] as const;

const typeOptions: SelectOption[] = [
  { value: 'text', label: 'Text', icon: <Icon name={Icons.Hash} /> },
  { value: 'voice', label: 'Voice', icon: <Icon name={Icons.Microphone} /> },
];

type CreateChannelModalProps = {
  guildId: string;
  open: boolean;
  onClose: () => void;
};

export function CreateChannelModal({
  guildId,
  open,
  onClose,
}: CreateChannelModalProps): React.JSX.Element {
  const titleId = useId();
  const nameId = useId();
  const typeId = useId();
  const emojiId = useId();
  const gameId = useId();
  const openRef = useRef(open);
  const createChannel = useCreateChannel(guildId);
  const gameTags = useGameTags(open);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<CreateChannelValues>({
    resolver: zodResolver(createChannelSchema),
    defaultValues: { name: '', type: 'text', emoji: '', gameTag: '' },
  });

  openRef.current = open;

  useEffect(() => {
    if (open) {
      return;
    }
    reset({ name: '', type: 'text', emoji: '', gameTag: '' });
  }, [open, reset]);

  const onInvalid = (formErrors: FieldErrors<CreateChannelValues>): void => {
    const first = fieldOrder.find((name) => formErrors[name]);
    if (first) {
      setFocus(first);
    }
  };

  const onSubmit = async (values: CreateChannelValues): Promise<void> => {
    const gameTag = values.gameTag.trim();
    try {
      await createChannel.mutateAsync({
        name: values.name.trim(),
        type: values.type,
        emoji: values.emoji.trim(),
        ...(gameTag ? { gameTag } : {}),
      });
      onClose();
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

  const gameOptions: SelectOption[] = [
    { value: '', label: 'No game' },
    ...(gameTags.data ?? []).map((tag) => {
      const iconUrl = gameIcons[tag.slug];
      return {
        value: tag.slug,
        label: tag.name,
        ...(iconUrl
          ? {
              icon: <img className={styles.gameIcon} src={iconUrl} alt="" />,
            }
          : {}),
      };
    }),
  ];
  const pending = createChannel.isPending;

  return (
    <Dialog open={open} onClose={onClose} title="New channel" titleId={titleId}>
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
            focus={!fieldOrder.some((name) => errors[name])}
          />
        ) : null}
        <TextInput
          id={nameId}
          label="Channel name"
          autoComplete="off"
          error={errors.name?.message}
          disabled={pending}
          {...register('name')}
        />
        <div className={styles.field}>
          <span className={styles.label}>Channel type</span>
          <Controller
            name="type"
            control={control}
            render={({ field }) => (
              <Select
                id={typeId}
                ref={field.ref}
                label="Channel type"
                options={typeOptions}
                value={field.value}
                onChange={field.onChange}
                disabled={pending}
                error={errors.type?.message}
              />
            )}
          />
        </div>
        <Controller
          name="emoji"
          control={control}
          render={({ field }) => (
            <EmojiSelect
              id={emojiId}
              ref={field.ref}
              label="Emoji"
              value={field.value}
              onChange={field.onChange}
              disabled={pending}
              error={errors.emoji?.message}
            />
          )}
        />
        <div className={styles.field}>
          <span className={styles.label}>Game</span>
          <Controller
            name="gameTag"
            control={control}
            render={({ field }) => (
              <Select
                id={gameId}
                ref={field.ref}
                label="Game"
                options={gameOptions}
                value={field.value}
                onChange={field.onChange}
                disabled={pending || gameTags.isPending}
                error={errors.gameTag?.message}
              />
            )}
          />
          {gameTags.isError ? (
            <p className={styles.hint}>Games could not be loaded.</p>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            Create channel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
