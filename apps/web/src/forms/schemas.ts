import { z } from 'zod';
import {
  combineLocalDateTime,
  EVENT_DESCRIPTION_LIMIT,
  EVENT_MAX_DURATION,
  EVENT_MAX_SLOTS,
  EVENT_MIN_DURATION,
  EVENT_MIN_SLOTS,
  EVENT_NAME_LIMIT,
  isTimeValue,
  parseDateValue,
} from '../events/event-time';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address.'));

const passwordSchema = z
  .string()
  .min(8, 'Password must be 8–128 characters.')
  .max(128, 'Password must be 8–128 characters.');

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_]{3,32}$/,
    'Use 3–32 lowercase letters, numbers, or underscores.',
  );

const displayNameSchema = z
  .string()
  .trim()
  .refine((value) => value.length <= 64, {
    message: 'Display name must be 64 characters or fewer.',
  });

export const profileSchema = z.object({
  displayName: displayNameSchema.refine((value) => value.length > 0, {
    message: 'Enter a display name.',
  }),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Enter your current password.')
      .max(128, 'Password must be 8–128 characters.'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((values) => values.confirmPassword === values.newPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  })
  .refine(
    (values) =>
      values.currentPassword.length === 0 ||
      values.newPassword !== values.currentPassword,
    {
      path: ['newPassword'],
      message: 'Choose a password different from the current one.',
    },
  );

const currentPasswordSchema = z
  .string()
  .min(1, 'Enter your current password.')
  .max(128, 'Password must be 8–128 characters.');

export const changeEmailSchema = z.object({
  value: emailSchema,
  currentPassword: currentPasswordSchema,
});

export const changeUsernameSchema = z.object({
  value: usernameSchema,
  currentPassword: currentPasswordSchema,
});

export type ConfirmedChangeValues = z.infer<typeof changeEmailSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const registerSchema = z.object({
  email: emailSchema,
  username: usernameSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
});

const guildNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a guild name.')
  .max(100, 'Guild name must be 100 characters or fewer.');

const guildDescriptionSchema = z
  .string()
  .trim()
  .max(500, 'Description must be 500 characters or fewer.');

export const createGuildSchema = z.object({
  name: guildNameSchema,
  description: guildDescriptionSchema,
});

const sectionNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a section name.')
  .max(100, 'Section name must be 100 characters or fewer.');

export const createSectionSchema = z.object({
  name: sectionNameSchema,
});

const channelNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a channel name.')
  .max(100, 'Channel name must be 100 characters or fewer.');

export const createChannelSchema = z.object({
  name: channelNameSchema,
  type: z.enum(['text', 'voice']),
  emoji: z
    .string()
    .trim()
    .min(1, 'Choose an emoji.')
    .max(32, 'Emoji must be 32 characters or fewer.'),
  gameTag: z.string(),
});

const slotsMessage = `Enter a whole number from ${EVENT_MIN_SLOTS} to ${EVENT_MAX_SLOTS}.`;

export const eventSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Enter an event name.')
      .max(
        EVENT_NAME_LIMIT,
        `Event name must be ${EVENT_NAME_LIMIT} characters or fewer.`,
      ),
    date: z
      .string()
      .refine((value) => parseDateValue(value) !== null, 'Choose a date.'),
    time: z.string().refine(isTimeValue, 'Enter a time like 20:30.'),
    durationMinutes: z.string().refine((value) => {
      const minutes = Number(value);
      return (
        Number.isInteger(minutes) &&
        minutes >= EVENT_MIN_DURATION &&
        minutes <= EVENT_MAX_DURATION
      );
    }, 'Choose a duration.'),
    description: z
      .string()
      .trim()
      .max(
        EVENT_DESCRIPTION_LIMIT,
        `Description must be ${EVENT_DESCRIPTION_LIMIT} characters or fewer.`,
      ),
    maxSlots: z
      .string()
      .trim()
      .regex(/^\d+$/, slotsMessage)
      .refine((value) => {
        const slots = Number(value);
        return slots >= EVENT_MIN_SLOTS && slots <= EVENT_MAX_SLOTS;
      }, slotsMessage),
  })
  .refine(
    (values) => {
      const start = combineLocalDateTime(values.date, values.time);
      return start === null || start.getTime() > Date.now();
    },
    { path: ['time'], message: 'Choose a time in the future.' },
  );

export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;
export type ProfileValues = z.infer<typeof profileSchema>;
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
export type CreateGuildValues = z.infer<typeof createGuildSchema>;
export type CreateSectionValues = z.infer<typeof createSectionSchema>;
export type CreateChannelValues = z.infer<typeof createChannelSchema>;
export type EventValues = z.infer<typeof eventSchema>;
