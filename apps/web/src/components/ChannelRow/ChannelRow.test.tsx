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
        onSelect={vi.fn()}
        onRename={vi.fn()}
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
          onSelect={vi.fn()}
          onRename={vi.fn()}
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
          onSelect={vi.fn()}
          onRename={vi.fn()}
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
    renderRow({ onRemove });

    expect(
      screen.queryByRole('menuitem', { name: 'Move to a section' }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for general' }),
    );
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

  describe('rename', () => {
    function startRename(): HTMLInputElement {
      fireEvent.click(
        screen.getByRole('button', { name: 'Actions for general' }),
      );
      fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
      return screen.getByRole('textbox', {
        name: 'Channel name',
      }) as HTMLInputElement;
    }

    it('swaps the name for a focused input holding the current name', () => {
      renderRow();
      const input = startRename();
      expect(input).toHaveValue('general');
      expect(input).toHaveFocus();
      expect(
        screen.queryByRole('button', { name: 'general, text channel' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Actions for general' }),
      ).not.toBeInTheDocument();
      expect(input.closest('li')).toHaveAttribute('draggable', 'false');
    });

    it('saves once on Enter, even when the input then blurs', () => {
      const onRename = vi.fn();
      renderRow({ onRename });
      const input = startRename();
      fireEvent.change(input, { target: { value: ' new-name ' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.blur(input);
      expect(onRename).toHaveBeenCalledOnce();
      expect(onRename).toHaveBeenCalledWith('new-name');
      expect(
        screen.getByRole('button', { name: 'general, text channel' }),
      ).toBeInTheDocument();
    });

    it('saves when the input loses focus', () => {
      const onRename = vi.fn();
      renderRow({ onRename });
      const input = startRename();
      fireEvent.change(input, { target: { value: 'new-name' } });
      fireEvent.blur(input);
      expect(onRename).toHaveBeenCalledWith('new-name');
    });

    it('cancels on Escape', () => {
      const onRename = vi.fn();
      renderRow({ onRename });
      const input = startRename();
      fireEvent.change(input, { target: { value: 'new-name' } });
      fireEvent.keyDown(input, { key: 'Escape' });
      fireEvent.blur(input);
      expect(onRename).not.toHaveBeenCalled();
      expect(
        screen.getByRole('button', { name: 'general, text channel' }),
      ).toBeInTheDocument();
    });

    it('ignores an empty or unchanged name', () => {
      const onRename = vi.fn();
      renderRow({ onRename });
      let input = startRename();
      fireEvent.change(input, { target: { value: '   ' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      input = startRename();
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(onRename).not.toHaveBeenCalled();
    });
  });

  it('bolds a channel with unread messages and says so in its name', () => {
    renderRow({ unread: true, mentionCount: 1 });

    const button = screen.getByRole('button', {
      name: 'general, text channel, unread messages, 1 unread mention',
    });
    expect(button).toHaveClass(styles.unread);
    expect(button).toHaveAttribute('data-unread', 'true');
  });

  it('leaves a read channel plain', () => {
    renderRow();

    const button = screen.getByRole('button', {
      name: 'general, text channel',
    });
    expect(button).not.toHaveClass(styles.unread);
    expect(button).not.toHaveAttribute('data-unread');
  });

  it('shows unread mentions as a badge and in the button name', () => {
    renderRow({ mentionCount: 2 });

    expect(
      screen.getByRole('button', {
        name: 'general, text channel, 2 unread mentions',
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('mention-badge')).toHaveTextContent('2');
  });

  it('caps the badge at 99+ and hides it without mentions', () => {
    const { rerender } = render(
      <ul>
        <ChannelRow
          channel={general}
          canManage={false}
          selected={false}
          onSelect={vi.fn()}
          onRename={vi.fn()}
          onRemove={vi.fn()}
          onDragStart={vi.fn()}
          mentionCount={1}
        />
      </ul>,
    );
    expect(
      screen.getByRole('button', {
        name: 'general, text channel, 1 unread mention',
      }),
    ).toBeInTheDocument();

    rerender(
      <ul>
        <ChannelRow
          channel={general}
          canManage={false}
          selected={false}
          onSelect={vi.fn()}
          onRename={vi.fn()}
          onRemove={vi.fn()}
          onDragStart={vi.fn()}
          mentionCount={250}
        />
      </ul>,
    );
    expect(screen.getByTestId('mention-badge')).toHaveTextContent('99+');

    rerender(
      <ul>
        <ChannelRow
          channel={general}
          canManage={false}
          selected={false}
          onSelect={vi.fn()}
          onRename={vi.fn()}
          onRemove={vi.fn()}
          onDragStart={vi.fn()}
          mentionCount={0}
        />
      </ul>,
    );
    expect(screen.queryByTestId('mention-badge')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'general, text channel' }),
    ).toBeInTheDocument();
  });
});
