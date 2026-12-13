import type { Meta, StoryObj } from '@storybook/react-vite';
import { ApiError } from '../../api/errors';
import { ChangePasswordForm } from './ChangePasswordForm';

const meta = {
  title: 'Components/ChangePasswordForm',
  component: ChangePasswordForm,
  args: {
    pending: false,
    onSubmit: async () => undefined,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 480 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChangePasswordForm>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Pending: Story = {
  args: { pending: true },
};

export const WrongCurrentPassword: Story = {
  args: {
    onSubmit: async () => {
      throw new ApiError(
        400,
        { currentPassword: 'currentPassword is incorrect' },
        null,
      );
    },
  },
};
