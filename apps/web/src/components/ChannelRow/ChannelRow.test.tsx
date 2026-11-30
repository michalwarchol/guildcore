import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Channel, ChannelTree } from '../../api/channels';
import { ChannelRow } from './ChannelRow';

const guildId = 'guild-1';
const raidsId = '11111111-1111-4111-8111-111111111111';
const tacticsId = '22222222-2222-4222-8222-222222222222';

function channel(
  id: string,
  name: string,
  type: Channel['type'],
  sectionId: string | null,
): Channel {
  return {
    id,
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
    {
      id: raidsId,
      guildId,
      name: 'Raids',
      position: 0,
      channels: [],
    },
    {
      id: tacticsId,
      guildId,
      name: 'Tactics',
      position: 1,
      channels: [],
    },
  ],
  channels: [],
};

const general = channel('channel-general', 'general', 'text', raidsId);
const voice = channel('channel-voice', 'raid-voice', 'voice', raidsId);

function renderRow(
  props: Partial<React.ComponentProps<typeof ChannelRow>> = {},
): void {
  render(
    <ul>
      <ChannelRow
        channel={general}
        tree={tree}
        canManage
        selected={false}
        menuOpen={false}
        moveOpen={false}
        onSelect={vi.fn()}
        onToggleMenu={vi.fn()}
        onToggleMove={vi.fn()}
        onMove={vi.fn()}
        onRemove={vi.fn()}
        onDragStart={vi.fn()}
        {...props}
      />
    </ul>,
  );
}

describe('ChannelRow', () => {
  it('uses a hash for text and a microphone for voice', () => {
    const { rerender } = render(
      <ul>
        <ChannelRow
          channel={general}
          tree={tree}
          canManage={false}
          selected={false}
          menuOpen={false}
          moveOpen={false}
          onSelect={vi.fn()}
          onToggleMenu={vi.fn()}
          onToggleMove={vi.fn()}
          onMove={vi.fn()}
          onRemove={vi.fn()}
          onDragStart={vi.fn()}
        />
      </ul>,
    );
    const text = screen.getByRole('button', { name: 'general, text channel' });
    expect(text.querySelector('rect')).toBeNull();
    expect(text.querySelector('path')?.getAttribute('d')).toContain('M9 4');

    rerender(
      <ul>
        <ChannelRow
          channel={voice}
          tree={tree}
          canManage={false}
          selected
          menuOpen={false}
          moveOpen={false}
          onSelect={vi.fn()}
          onToggleMenu={vi.fn()}
          onToggleMove={vi.fn()}
          onMove={vi.fn()}
          onRemove={vi.fn()}
          onDragStart={vi.fn()}
        />
      </ul>,
    );
    const voiceButton = screen.getByRole('button', {
      name: 'raid-voice, voice channel',
    });
    expect(voiceButton.querySelector('rect')).not.toBeNull();
    expect(voiceButton).toHaveAttribute('aria-current', 'true');
  });

  it('hides actions when the member cannot manage channels', () => {
    renderRow({ canManage: false });
    expect(
      screen.queryByRole('button', { name: 'Actions for general' }),
    ).not.toBeInTheDocument();
  });

  it('lists other sections and No section from the move menu', () => {
    const onToggleMove = vi.fn();
    const onMove = vi.fn();
    const onRemove = vi.fn();
    renderRow({
      menuOpen: true,
      moveOpen: true,
      onToggleMove,
      onMove,
      onRemove,
    });

    expect(
      screen.getByRole('menuitem', { name: 'Move to a section' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: 'Tactics' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Raids' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'No section' }));
    expect(onMove).toHaveBeenCalledWith(null);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledOnce();
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Move to a section' }),
    );
    expect(onToggleMove).toHaveBeenCalledOnce();
  });

  it('does not start a channel drag from the actions button', () => {
    const onDragStart = vi.fn();
    renderRow({ canManage: true, onDragStart });
    const transfer = {
      effectAllowed: 'all',
      dropEffect: 'none',
      setData: vi.fn(),
      getData: vi.fn(),
    } as unknown as DataTransfer;

    fireEvent.dragStart(
      screen.getByRole('button', { name: 'Actions for general' }),
      { dataTransfer: transfer },
    );
    expect(onDragStart).not.toHaveBeenCalled();

    fireEvent.dragStart(
      screen.getByRole('button', { name: 'general, text channel' }),
      { dataTransfer: transfer },
    );
    expect(onDragStart).toHaveBeenCalledOnce();
  });
});
