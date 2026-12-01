import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Channel } from '../../api/channels';
import { ChannelRow } from './ChannelRow';
import styles from './ChannelRow.module.scss';

const guildId = 'guild-1';
const raidsId = '11111111-1111-4111-8111-111111111111';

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
    emoji: '⚔️',
    gameTag: null,
    position: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const general = channel('channel-general', 'general', 'text', raidsId);
const voice = channel('channel-voice', 'raid-voice', 'voice', raidsId);

function renderRow(
  props: Partial<React.ComponentProps<typeof ChannelRow>> = {},
): void {
  render(
    <ul>
      <ChannelRow
        channel={general}
        canManage
        selected={false}
        menuOpen={false}
        onSelect={vi.fn()}
        onToggleMenu={vi.fn()}
        onRemove={vi.fn()}
        onDragStart={vi.fn()}
        {...props}
      />
    </ul>,
  );
}

describe('ChannelRow', () => {
  it('shows the channel emoji beside the type icon', () => {
    const { rerender } = render(
      <ul>
        <ChannelRow
          channel={general}
          canManage={false}
          selected={false}
          menuOpen={false}
          onSelect={vi.fn()}
          onToggleMenu={vi.fn()}
          onRemove={vi.fn()}
          onDragStart={vi.fn()}
        />
      </ul>,
    );
    const text = screen.getByRole('button', { name: 'general, text channel' });
    const emoji = text.querySelector(`.${styles.emoji}`);
    const icon = text.querySelector('svg');
    expect(text.querySelector('rect')).toBeNull();
    expect(text.querySelector('path')?.getAttribute('d')).toContain('M9 4');
    expect(emoji).toHaveTextContent('⚔️');
    expect(emoji).toHaveAttribute('aria-hidden', 'true');
    expect(icon).not.toBeNull();
    expect(emoji).not.toBeNull();
    if (!icon || !emoji) {
      return;
    }
    expect(
      icon.compareDocumentPosition(emoji) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    rerender(
      <ul>
        <ChannelRow
          channel={voice}
          canManage={false}
          selected
          menuOpen={false}
          onSelect={vi.fn()}
          onToggleMenu={vi.fn()}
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
    expect(voiceButton).toHaveTextContent('⚔️');
  });

  it('hides actions when the member cannot manage channels', () => {
    renderRow({ canManage: false });
    expect(
      screen.queryByRole('button', { name: 'Actions for general' }),
    ).not.toBeInTheDocument();
  });

  it('removes the channel from its menu', () => {
    const onRemove = vi.fn();
    renderRow({ menuOpen: true, onRemove });

    expect(
      screen.queryByRole('menuitem', { name: 'Move to a section' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    expect(onRemove).toHaveBeenCalledOnce();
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
