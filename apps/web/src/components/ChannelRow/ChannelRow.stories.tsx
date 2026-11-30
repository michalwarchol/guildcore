import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import type { Channel, ChannelTree } from '../../api/channels';
import { ChannelRow } from './ChannelRow';

const guildId = 'guild-1';
const raidsId = '11111111-1111-4111-8111-111111111111';
const tacticsId = '22222222-2222-4222-8222-222222222222';

function channel(
  name: string,
  type: Channel['type'],
  sectionId: string | null,
): Channel {
  return {
    id: name,
    guildId,
    sectionId,
    name,
    type,
    emoji: 'x',
    gameTag: null,
    position: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const tree: ChannelTree = {
  canManage: true,
  sections: [
    { id: raidsId, guildId, name: 'Raids', position: 0, channels: [] },
    { id: tacticsId, guildId, name: 'Tactics', position: 1, channels: [] },
  ],
  channels: [],
};

const meta = {
  title: 'Components/ChannelRow',
  component: ChannelRow,
  args: {
    channel: channel('general', 'text', raidsId),
    tree,
    canManage: false,
    selected: false,
    menuOpen: false,
    moveOpen: false,
    onSelect: fn(),
    onToggleMenu: fn(),
    onToggleMove: fn(),
    onMove: fn(),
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
    channel: channel('raid-voice', 'voice', raidsId),
  },
};

export const Selected: Story = {
  args: {
    selected: true,
  },
};

export const MenuOpen: Story = {
  args: {
    canManage: true,
    menuOpen: true,
  },
};

export const MoveMenu: Story = {
  args: {
    canManage: true,
    menuOpen: true,
    moveOpen: true,
  },
};
