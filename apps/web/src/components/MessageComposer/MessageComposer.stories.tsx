import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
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

function sampleFile(name: string, type: string, size: number): File {
  const file = new File(['sample'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

export const WithFiles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(canvas.getByLabelText('Image files'), [
      sampleFile('boss-fight.png', 'image/png', 2_310_400),
    ]);
    await userEvent.upload(canvas.getByLabelText('Attachment files'), [
      sampleFile('raid-plan.pdf', 'application/pdf', 482_133),
    ]);
    await expect(
      canvas.getByRole('list', { name: 'Files to send' }),
    ).toBeInTheDocument();
  },
};

export const FileError: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(
      canvas.getByLabelText('Attachment files'),
      [sampleFile('setup.exe', 'application/x-msdownload', 1_000)],
      { applyAccept: false },
    );
    await expect(canvas.getByRole('alert')).toBeInTheDocument();
  },
};

export const Sending: Story = {
  args: {
    sending: true,
    defaultText: 'On my way',
  },
};
