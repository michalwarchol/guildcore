import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Message } from '../../api/messages';
import { mentionMembers } from './mention-text';
import { MessageRow } from './MessageRow';

const ROWAN = '11111111-1111-4111-8111-111111111111';
const MINA = '22222222-2222-4222-8222-222222222222';
const GONE = '99999999-9999-4999-8999-999999999999';
const members = mentionMembers([
  { id: ROWAN, username: 'rowan', displayName: 'Rowan Ash' },
  { id: MINA, username: 'mina', displayName: 'Mina Cole' },
]);

const message: Message = {
  id: 'message-1',
  channelId: 'channel-1',
  author: {
    id: 'user-1',
    username: 'rowan',
    displayName: 'Rowan Ash',
    avatarUrl: null,
  },
  clientMessageId: null,
  kind: 'user',
  parts: [{ type: 'text', text: 'Anyone playing tonight?' }],
  createdAt: '2026-12-03T15:04:00.000Z',
  editedAt: null,
  deletedAt: null,
  pinnedAt: null,
  pinnedBy: null,
};

const meta = {
  title: 'Components/MessageRow',
  component: MessageRow,
  args: {
    message,
    showAuthor: true,
  },
} satisfies Meta<typeof MessageRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithAuthor: Story = {};

export const AdministratorAuthor: Story = {
  args: {
    authorTier: 'administrator',
  },
};

export const ModeratorAuthor: Story = {
  args: {
    authorTier: 'moderator',
  },
};

export const MemberAuthor: Story = {
  args: {
    authorTier: 'member',
  },
};

export const Continuation: Story = {
  args: {
    showAuthor: false,
  },
};

export const Pinned: Story = {
  args: {
    message: {
      ...message,
      pinnedAt: '2026-12-03T16:00:00.000Z',
      pinnedBy: {
        id: 'user-2',
        username: 'mina',
        displayName: 'Mina Cole',
        avatarUrl: null,
      },
    },
  },
};

export const PinnedContinuation: Story = {
  args: {
    ...Pinned.args,
    showAuthor: false,
  },
};

/** The message a reader just jumped to from the pinned list. */
export const Highlighted: Story = {
  args: {
    highlighted: true,
  },
};

export const Deleted: Story = {
  args: {
    message: {
      ...message,
      parts: [],
      deletedAt: '2026-12-03T16:00:00.000Z',
    },
  },
};

const SCREENSHOT =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"%3E%3Crect width="320" height="180" fill="%235865f2"/%3E%3Ccircle cx="90" cy="70" r="28" fill="%23fff"/%3E%3C/svg%3E';

export const WithImages: Story = {
  args: {
    message: {
      ...message,
      parts: [
        {
          type: 'image',
          url: SCREENSHOT,
          contentType: 'image/png',
          size: 182_000,
        },
        {
          type: 'image',
          url: `${SCREENSHOT}#2`,
          contentType: 'image/png',
          size: 96_000,
        },
      ],
    },
  },
};

export const WithAttachments: Story = {
  args: {
    message: {
      ...message,
      parts: [
        {
          type: 'attachment',
          url: '#raid-plan',
          filename: 'raid-plan.pdf',
          contentType: 'application/pdf',
          size: 482_133,
        },
        {
          type: 'attachment',
          url: '#scores',
          filename: 'scores.csv',
          contentType: 'text/plain; charset=utf-8',
          size: 1_820,
        },
      ],
    },
  },
};

export const Mixed: Story = {
  args: {
    message: {
      ...message,
      editedAt: '2026-12-03T15:10:00.000Z',
      parts: [
        { type: 'text', text: 'Plan and map for tonight' },
        {
          type: 'image',
          url: SCREENSHOT,
          contentType: 'image/png',
          size: 182_000,
        },
        {
          type: 'attachment',
          url: '#raid-plan',
          filename: 'raid-plan.pdf',
          contentType: 'application/pdf',
          size: 482_133,
        },
      ],
    },
  },
};

export const PendingFiles: Story = {
  args: {
    message: {
      ...message,
      pending: true,
      parts: [
        { type: 'text', text: 'Uploading…' },
        { type: 'image', url: '', contentType: 'image/png', size: 182_000 },
        {
          type: 'attachment',
          url: '',
          filename: 'raid-plan.pdf',
          contentType: 'application/pdf',
          size: 482_133,
        },
      ],
    },
  },
};

export const WithEvent: Story = {
  args: {
    message: {
      ...message,
      parts: [
        {
          type: 'event',
          eventId: 'event-1',
          name: 'Raid night: Molten Core',
          description: 'Bring fire resistance gear and consumables.',
          startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          durationMinutes: 120,
          maxSlots: 5,
        },
      ],
    },
  },
};

/** The reader is mentioned: their name shows in gold. */
export const MentionsYou: Story = {
  args: {
    message: {
      ...message,
      parts: [{ type: 'text', text: `<@${ROWAN}> can you tank tonight?` }],
    },
    currentUserId: ROWAN,
    mentionMembers: members,
  },
};

/** Someone else is mentioned: their name shows in blue. */
export const MentionsSomeoneElse: Story = {
  args: {
    message: {
      ...message,
      parts: [{ type: 'text', text: `Ask <@${MINA}>, she has the plan.` }],
    },
    currentUserId: ROWAN,
    mentionMembers: members,
  },
};

export const MentionsUnknownMember: Story = {
  args: {
    message: {
      ...message,
      parts: [{ type: 'text', text: `Thanks <@${GONE}> for the carry!` }],
    },
    currentUserId: ROWAN,
    mentionMembers: members,
  },
};
