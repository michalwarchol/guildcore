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

export const WithEventButton: Story = {
  args: { onCreateEvent: fn() },
};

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

const SAMPLE_CONTENT: Record<string, BlobPart> = {
  'image/png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'application/pdf': '%PDF-1.4\n',
};

function sampleFile(name: string, type: string, size: number): File {
  const file = new File([SAMPLE_CONTENT[type] ?? 'sample'], name, { type });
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
      await canvas.findByRole('list', { name: 'Files to send' }),
    ).toHaveTextContent('raid-plan.pdf');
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
    await expect(await canvas.findByRole('alert')).toBeInTheDocument();
  },
};

export const Sending: Story = {
  args: {
    sending: true,
    defaultText: 'On my way',
  },
};

const mentionCandidates = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    username: 'ada',
    displayName: 'Ada Lovelace',
    avatarUrl: null,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    username: 'adam_l',
    displayName: 'Adam Lin',
    avatarUrl: null,
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    username: 'grace',
    displayName: 'Grace Hopper',
    avatarUrl: null,
  },
];

/** Typing `@` suggests guild members; ↑/↓ to move, Enter or Tab to pick. */
export const MentionAutocomplete: Story = {
  args: { members: mentionCandidates },
  decorators: [
    (Story) => (
      <div style={{ paddingTop: 200 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Message #general'), 'gg @ad');
    await expect(
      await canvas.findByRole('listbox', { name: 'Members to mention' }),
    ).toHaveTextContent('Ada Lovelace');
  },
};
