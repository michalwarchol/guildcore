import type { Meta, StoryObj } from '@storybook/react-vite';
import { ApiError } from '../../api/errors';
import { changeEmailSchema, changeUsernameSchema } from '../../forms/schemas';
import { ConfirmedChangeForm } from './ConfirmedChangeForm';

const meta = {
  title: 'Components/ConfirmedChangeForm',
  component: ConfirmedChangeForm,
  args: {
    field: 'email',
    label: 'Email',
    type: 'email',
    autoComplete: 'email',
    currentValue: 'rowan@example.com',
    schema: changeEmailSchema,
    conflictMessage: 'This email is already registered.',
    successMessage: 'Email changed.',
    submitLabel: 'Change email',
    onSubmit: async () => undefined,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 480 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ConfirmedChangeForm>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Email: Story = {};

export const Username: Story = {
  args: {
    field: 'username',
    label: 'Username',
    type: 'text',
    autoComplete: 'username',
    hint: '3–32 lowercase letters, numbers, or underscores.',
    currentValue: 'rowan',
    schema: changeUsernameSchema,
    conflictMessage: 'This username is taken.',
    successMessage: 'Username changed.',
    submitLabel: 'Change username',
  },
};

export const Taken: Story = {
  args: {
    onSubmit: async () => {
      throw new ApiError(409, {}, null);
    },
  },
};
