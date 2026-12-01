import { z } from 'zod';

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

export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;
export type CreateGuildValues = z.infer<typeof createGuildSchema>;
export type CreateSectionValues = z.infer<typeof createSectionSchema>;
export type CreateChannelValues = z.infer<typeof createChannelSchema>;
