import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef } from 'react';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { ApiError, FORM_MESSAGES } from '../../api/errors';
import {
  useCreateEvent,
  useUpdateEvent,
  type EventChanges,
  type EventDetails,
} from '../../api/events';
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
import { eventSchema, type EventValues } from '../../forms/schemas';
import { Button } from '../Button/Button';
import { DatePicker } from '../DatePicker/DatePicker';
import { Dialog } from '../Dialog/Dialog';
import { FormAlert } from '../FormAlert/FormAlert';
import { Select, type SelectOption } from '../Select/Select';
import { Textarea } from '../Textarea/Textarea';
import { TextInput } from '../TextInput/TextInput';
import { TimePicker } from '../TimePicker/TimePicker';
import styles from './EventModal.module.scss';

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

export type EventModalProps = {
  channelId: string;
  channelName?: string;
  /** The event to update; without it the form creates a new one. */
  event?: EventDetails | null;
  open: boolean;
  onClose: () => void;
};

/** Creates an event in a channel, or updates an existing one. */
export function EventModal({
  channelId,
  channelName,
  event = null,
  open,
  onClose,
}: EventModalProps): React.JSX.Element {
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
  const updateEvent = useUpdateEvent();
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors, dirtyFields },
  } = useForm<EventValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: newEventValues(new Date()),
  });

  openRef.current = open;

  useEffect(() => {
    if (open) {
      reset(event ? eventValues(event) : newEventValues(new Date()));
      clientMessageId.current = null;
    }
  }, [open, event, reset]);

  const onInvalid = (formErrors: FieldErrors<EventValues>): void => {
    const first = fieldOrder.find((name) => formErrors[name]);
    if (first) {
      setFocus(first);
    }
  };

  const onSubmit = async (values: EventValues): Promise<void> => {
    const start = combineLocalDateTime(values.date, values.time);
    if (!start) {
      setError('time', { message: 'Enter a time like 20:30.' });
      return;
    }
    const details = {
      name: values.name,
      description: values.description,
      startsAt: start.toISOString(),
      durationMinutes: Number(values.durationMinutes),
      maxSlots: Number(values.maxSlots),
    };
    try {
      if (event) {
        // Only what was edited, so saving never undoes someone else's change.
        const changes: EventChanges = {
          ...(dirtyFields.name && { name: details.name }),
          ...(dirtyFields.description && { description: details.description }),
          ...((dirtyFields.date || dirtyFields.time) && {
            startsAt: details.startsAt,
          }),
          ...(dirtyFields.durationMinutes && {
            durationMinutes: details.durationMinutes,
          }),
          ...(dirtyFields.maxSlots && { maxSlots: details.maxSlots }),
        };
        if (Object.keys(changes).length > 0) {
          await updateEvent.mutateAsync({ eventId: event.id, changes });
        }
      } else {
        clientMessageId.current ??= crypto.randomUUID();
        await createEvent.mutateAsync({
          clientMessageId: clientMessageId.current,
          ...details,
        });
        clientMessageId.current = null;
      }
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
        setError('root', {
          message: event
            ? updateFailureMessage(error.status)
            : createFailureMessage(error.status),
        });
        return;
      }
      setError('root', { message: FORM_MESSAGES.unreachable });
    }
  };

  const pending = createEvent.isPending || updateEvent.isPending;

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!pending) {
          onClose();
        }
      }}
      title={event ? 'Update event' : 'New event'}
      titleId={titleId}
      describedBy={descriptionId}
    >
      <p className={styles.intro} id={descriptionId}>
        {event
          ? 'Saving changes removes everyone except the host. They will need to sign up again.'
          : `Posted in #${channelName}. You join it automatically.`}
      </p>
      <form
        className={styles.form}
        aria-labelledby={titleId}
        noValidate
        onSubmit={(submitted) => {
          void handleSubmit(onSubmit, onInvalid)(submitted);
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
                  options={durationOptionsFor(event?.durationMinutes)}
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
            hint={event ? 'Including the host' : 'Including you'}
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
            {event ? 'Save changes' : 'Create event'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** The presets, plus the event's own duration when it is not one of them. */
function durationOptionsFor(minutes: number | undefined): SelectOption[] {
  if (
    minutes === undefined ||
    DURATION_PRESETS.some((preset) => preset === minutes)
  ) {
    return durationOptions;
  }
  return [
    ...durationOptions,
    { value: String(minutes), label: formatDuration(minutes) },
  ].sort((a, b) => Number(a.value) - Number(b.value));
}

function eventValues(event: EventDetails): EventValues {
  const start = new Date(event.startsAt);
  return {
    name: event.name,
    date: toDateValue(start),
    time: toTimeValue(start),
    durationMinutes: String(event.durationMinutes),
    description: event.description,
    maxSlots: String(event.maxSlots),
  };
}

function newEventValues(now: Date): EventValues {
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

function updateFailureMessage(status: number): string {
  if (status === 403) {
    return 'You cannot update this event.';
  }
  if (status === 404) {
    return 'This event no longer exists.';
  }
  if (status === 409) {
    return 'This event has already started.';
  }
  if (status === 429) {
    return 'Too many changes. Wait a moment and try again.';
  }
  return 'Event could not be updated.';
}

function createFailureMessage(status: number): string {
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
