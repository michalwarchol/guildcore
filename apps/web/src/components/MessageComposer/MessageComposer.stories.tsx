import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { MESSAGE_TEXT_LIMIT } from '../../api/messages';
import { MessageComposer } from './MessageComposer';

const meta = {
  title: 'Components/MessageComposer',
  component: MessageComposer,
  args: {
    channelName: 'general',
    onSend: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 480 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MessageComposer>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const OverLimit: Story = {
  args: {
    defaultText: 'a'.repeat(MESSAGE_TEXT_LIMIT + 1),
  },
};

export const SendError: Story = {
  args: {
    error: 'Message could not be sent.',
  },
};

export const Editing: Story = {
  args: {
    editing: true,
    editingPreview: 'Anyone playing tonight?',
    defaultText: 'Anyone playing tonight?',
    onCancel: fn(),
  },
};
