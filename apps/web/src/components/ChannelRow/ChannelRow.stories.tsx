import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { Channel } from '../../api/channels';
import { ChannelRow } from './ChannelRow';

const guildId = 'guild-1';
const raidsId = '11111111-1111-4111-8111-111111111111';

function channel(name: string, type: Channel['type']): Channel {
  return {
    id: name,
    guildId,
    sectionId: raidsId,
    name,
    type,
    emoji: '⚔️',
    gameTag: null,
    position: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const meta = {
  title: 'Components/ChannelRow',
  component: ChannelRow,
  args: {
    channel: channel('general', 'text'),
    canManage: false,
    selected: false,
    onSelect: fn(),
    onRename: fn(),
    onRemove: fn(),
    onDragStart: fn(),
  },
  decorators: [
    (Story) => (
      <ul style={{ width: 240, margin: 0, padding: 0, listStyle: 'none' }}>
        <Story />
      </ul>
    ),
  ],
} satisfies Meta<typeof ChannelRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Text: Story = {};

export const Voice: Story = {
  args: {
    channel: channel('raid-voice', 'voice'),
  },
};

export const Selected: Story = {
  args: {
    selected: true,
  },
};

export const Manageable: Story = {
  args: {
    canManage: true,
  },
};

export const Unread: Story = {
  args: { unread: true },
};

export const UnreadWithMentions: Story = {
  args: { unread: true, mentionCount: 2 },
};

export const WithMentions: Story = {
  args: { mentionCount: 3 },
};

export const WithManyMentions: Story = {
  args: { mentionCount: 142 },
};

export const SelectedWithMentions: Story = {
  args: { mentionCount: 1, selected: true },
};
