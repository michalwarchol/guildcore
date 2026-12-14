import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';
import type { Message, MessagePart } from '../../api/messages';
import { PinnedMessages } from './PinnedMessages';

function pinned(
  id: string,
  authorName: string,
  parts: MessagePart[],
  pinnedAt: string,
): Message {
  return {
    id,
    channelId: 'channel-1',
    author: {
      id: authorName,
      username: authorName.toLowerCase(),
      displayName: authorName,
      avatarUrl: null,
    },
    clientMessageId: null,
    kind: 'user',
    parts,
    createdAt: '2026-11-20T19:30:00.000Z',
    editedAt: null,
    deletedAt: null,
    pinnedAt,
    pinnedBy: {
      id: 'mina',
      username: 'mina',
      displayName: 'Mina Cole',
      avatarUrl: null,
    },
  };
}

const messages: Message[] = [
  pinned(
    'rules',
    'Rowan Ash',
    [
      {
        type: 'text',
        text: 'Raid rules: be on voice ten minutes early, bring your own consumables, and check the roster sheet before Friday. Anyone without a signup by Thursday night loses their slot to the bench. Questions go in #raid-planning, not here.',
      },
    ],
    '2026-12-03T18:00:00.000Z',
  ),
  pinned(
    'event',
    'Mina Cole',
    [
      {
        type: 'event',
        eventId: 'event-1',
        name: 'Raid night',
        description: 'Bring potions',
        startsAt: '2026-12-12T20:00:00.000Z',
        durationMinutes: 120,
        maxSlots: 10,
      },
    ],
    '2026-12-02T18:00:00.000Z',
  ),
  pinned(
    'images',
    'Ivo Park',
    [
      { type: 'image', url: '', contentType: 'image/png', size: 10 },
      { type: 'image', url: '', contentType: 'image/png', size: 10 },
    ],
    '2026-12-01T18:00:00.000Z',
  ),
  pinned(
    'file',
    'Rowan Ash',
    [
      {
        type: 'attachment',
        url: '',
        filename: 'roster.pdf',
        contentType: 'application/pdf',
        size: 2048,
      },
    ],
    '2026-11-30T18:00:00.000Z',
  ),
];

const meta = {
  title: 'Components/PinnedMessages',
  component: PinnedMessages,
  args: {
    channelName: 'general',
    open: true,
    onOpenChange: fn(),
    messages,
    onJump: fn(),
    onUnpin: fn(),
    memberTiers: new Map([
      ['Rowan Ash', 'administrator' as const],
      ['Mina Cole', 'moderator' as const],
    ]),
  },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open);
    return (
      <div
        style={{ display: 'flex', justifyContent: 'flex-end', minHeight: 520 }}
      >
        <PinnedMessages
          {...args}
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            args.onOpenChange(next);
          }}
        />
      </div>
    );
  },
} satisfies Meta<typeof PinnedMessages>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const Closed: Story = {
  args: { open: false },
};

export const Empty: Story = {
  args: { messages: [] },
};

export const Loading: Story = {
  args: { messages: undefined, loading: true },
};

export const LoadError: Story = {
  args: { messages: undefined, error: true },
};

export const Unpinning: Story = {
  args: { unpinningId: 'rules' },
};
