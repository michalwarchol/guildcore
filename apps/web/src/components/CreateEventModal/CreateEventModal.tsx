import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import { useCreateEvent, type CreatedEvent } from '../../api/events';
import {
  combineLocalDateTime,
  DURATION_PRESETS,
  EVENT_DESCRIPTION_LIMIT,
  EVENT_MAX_SLOTS,
  EVENT_MIN_SLOTS,
  formatDuration,
  nextWholeHour,
  toDateValue,
  toTimeValue,
} from '../../events/event-time';
import { applyApiError } from '../../forms/apply-api-error';
import { createEventSchema, type CreateEventValues } from '../../forms/schemas';
import { Button } from '../Button/Button';
import { DatePicker } from '../DatePicker/DatePicker';
import { Dialog } from '../Dialog/Dialog';
import { FormAlert } from '../FormAlert/FormAlert';
import { Select, type SelectOption } from '../Select/Select';
import { Textarea } from '../Textarea/Textarea';
import { TextInput } from '../TextInput/TextInput';
import { TimePicker } from '../TimePicker/TimePicker';
import styles from './CreateEventModal.module.scss';

const fieldOrder = [
  'name',
  'date',
  'time',
  'durationMinutes',
  'maxSlots',
  'description',
] as const;

const serverFields = [
  'name',
  'durationMinutes',
  'maxSlots',
  'description',
] as const;

const durationOptions: SelectOption[] = DURATION_PRESETS.map((minutes) => ({
  value: String(minutes),
  label: formatDuration(minutes),
}));

export type CreateEventModalProps = {
  channelId: string;
  channelName: string;
  open: boolean;
  onClose: () => void;
  onCreated?: (created: CreatedEvent) => void;
};

export function CreateEventModal({
  channelId,
  channelName,
  open,
  onClose,
  onCreated,
}: CreateEventModalProps): React.JSX.Element {
  const titleId = useId();
  const descriptionId = useId();
  const nameId = useId();
  const dateId = useId();
  const timeId = useId();
  const durationId = useId();
  const slotsId = useId();
  const notesId = useId();
  const openRef = useRef(open);
  // Reused on retry, so a request that reached the server is not posted twice.
  const clientMessageId = useRef<string | null>(null);
  const createEvent = useCreateEvent(channelId);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<CreateEventValues>({
    resolver: zodResolver(createEventSchema),
    defaultValues: defaultValues(new Date()),
  });

  openRef.current = open;

  useEffect(() => {
    if (open) {
      reset(defaultValues(new Date()));
      clientMessageId.current = null;
    }
  }, [open, reset]);

  const onInvalid = (formErrors: FieldErrors<CreateEventValues>): void => {
    const first = fieldOrder.find((name) => formErrors[name]);
    if (first) {
      setFocus(first);
    }
  };

  const onSubmit = async (values: CreateEventValues): Promise<void> => {
    const start = combineLocalDateTime(values.date, values.time);
    if (!start) {
      setError('time', { message: 'Enter a time like 20:30.' });
      return;
    }
    clientMessageId.current ??= crypto.randomUUID();
    try {
      const created = await createEvent.mutateAsync({
        clientMessageId: clientMessageId.current,
        name: values.name,
        description: values.description,
        startsAt: start.toISOString(),
        durationMinutes: Number(values.durationMinutes),
        maxSlots: Number(values.maxSlots),
      });
      clientMessageId.current = null;
      onCreated?.(created);
      onClose();
    } catch (error) {
      if (!openRef.current) {
        return;
      }
      if (error instanceof ApiError) {
        if (error.status === 400) {
          applyApiError(error, setError, setFocus, serverFields);
          if (
            !error.formMessage &&
            Object.keys(error.fieldErrors).length === 0
          ) {
            setError('root', { message: 'Check the event details.' });
          }
          return;
        }
        setError('root', { message: failureMessage(error.status) });
        return;
      }
      setError('root', { message: FORM_MESSAGES.unreachable });
    }
  };

  const pending = createEvent.isPending;

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!pending) {
          onClose();
        }
      }}
      title="New event"
      titleId={titleId}
      describedBy={descriptionId}
    >
      <p className={styles.intro} id={descriptionId}>
        Posted in #{channelName}. You join it automatically.
      </p>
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
          label="Event name"
          autoComplete="off"
          maxLength={100}
          error={errors.name?.message}
          disabled={pending}
          {...register('name')}
        />
        <div className={styles.row}>
          <Controller
            name="date"
            control={control}
            render={({ field }) => (
              <DatePicker
                id={dateId}
                ref={field.ref}
                label="Date"
                value={field.value}
                onChange={field.onChange}
                min={toDateValue(new Date())}
                disabled={pending}
                error={errors.date?.message}
              />
            )}
          />
          <Controller
            name="time"
            control={control}
            render={({ field }) => (
              <TimePicker
                id={timeId}
                ref={field.ref}
                label="Time"
                value={field.value}
                onChange={field.onChange}
                disabled={pending}
                error={errors.time?.message}
              />
            )}
          />
        </div>
        <div className={styles.row}>
          <div className={styles.field}>
            <span className={styles.label}>Duration</span>
            <Controller
              name="durationMinutes"
              control={control}
              render={({ field }) => (
                <Select
                  id={durationId}
                  ref={field.ref}
                  label="Duration"
                  options={durationOptions}
                  value={field.value}
                  onChange={field.onChange}
                  disabled={pending}
                  error={errors.durationMinutes?.message}
                />
              )}
            />
          </div>
          <TextInput
            id={slotsId}
            label="Max slots"
            type="number"
            inputMode="numeric"
            min={EVENT_MIN_SLOTS}
            max={EVENT_MAX_SLOTS}
            step={1}
            hint="Including you"
            error={errors.maxSlots?.message}
            disabled={pending}
            {...register('maxSlots')}
          />
        </div>
        <Textarea
          id={notesId}
          label="Description"
          lines={3}
          maxLength={EVENT_DESCRIPTION_LIMIT}
          hint="Optional"
          error={errors.description?.message}
          disabled={pending}
          {...register('description')}
        />
        <div className={styles.actions}>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            Create event
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function defaultValues(now: Date): CreateEventValues {
  const start = nextWholeHour(now);
  return {
    name: '',
    date: toDateValue(start),
    time: toTimeValue(start),
    durationMinutes: '60',
    description: '',
    maxSlots: '5',
  };
}

function failureMessage(status: number): string {
  if (status === 403) {
    return 'You cannot create events in this channel.';
  }
  if (status === 404) {
    return 'This channel no longer exists.';
  }
  if (status === 409) {
    return 'This event was already posted. Close this window to see it.';
  }
  if (status === 429) {
    return 'Too many events. Wait a moment and try again.';
  }
  return 'Event could not be created.';
}
