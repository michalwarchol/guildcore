import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Message, MessagePart } from '../../api/messages';
import { PinnedMessages, pinnedPreview } from './PinnedMessages';

function pinned(id: string, parts: MessagePart[]): Message {
  return {
    id,
    channelId: 'channel-1',
    author: {
      id: 'rowan',
      username: 'rowan',
      displayName: 'Rowan Ash',
      avatarUrl: null,
    },
    clientMessageId: null,
    kind: 'user',
    parts,
    createdAt: '2026-11-20T19:30:00.000Z',
    editedAt: null,
    deletedAt: null,
    pinnedAt: '2026-12-03T18:00:00.000Z',
    pinnedBy: {
      id: 'mina',
      username: 'mina',
      displayName: 'Mina Cole',
      avatarUrl: null,
    },
  };
}

const rules = pinned('rules', [{ type: 'text', text: 'Raid rules' }]);

type HarnessProps = Partial<React.ComponentProps<typeof PinnedMessages>>;

function Harness(props: HarnessProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p>Outside</p>
      <PinnedMessages
        channelName="general"
        open={open}
        onOpenChange={setOpen}
        messages={[rules]}
        onJump={vi.fn()}
        onUnpin={vi.fn()}
        {...props}
      />
    </>
  );
}

function trigger(): HTMLElement {
  return screen.getByRole('button', { name: 'Pinned' });
}

describe('PinnedMessages', () => {
  it('opens a list of pinned messages from the header button', () => {
    render(<Harness />);
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(trigger());

    const panel = screen.getByRole('dialog', { name: 'Pinned messages' });
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(within(panel).getByText('Raid rules')).toBeInTheDocument();
    expect(within(panel).getByText('Rowan Ash')).toBeInTheDocument();
    expect(within(panel).getByText('Pinned by Mina Cole')).toBeInTheDocument();

    fireEvent.click(trigger());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes on Escape, returning focus, and on a click outside', () => {
    render(<Harness />);
    fireEvent.click(trigger());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();

    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByText('Outside'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('jumps to a message and closes', () => {
    const onJump = vi.fn();
    render(<Harness onJump={onJump} />);
    fireEvent.click(trigger());

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Jump to message from Rowan Ash: Raid rules',
      }),
    );

    expect(onJump).toHaveBeenCalledWith(rules);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('unpins a message without leaving the list', () => {
    const onUnpin = vi.fn();
    const { rerender } = render(<Harness onUnpin={onUnpin} />);
    fireEvent.click(trigger());
    const unpin = screen.getByRole('button', {
      name: 'Unpin message from Rowan Ash',
    });

    fireEvent.click(unpin);
    expect(onUnpin).toHaveBeenCalledWith(rules);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    rerender(<Harness onUnpin={onUnpin} unpinningId="rules" />);
    expect(
      screen.getByRole('button', { name: 'Unpin message from Rowan Ash' }),
    ).toBeDisabled();
  });

  it('shows loading, error, and empty states', () => {
    const { rerender } = render(
      <PinnedMessages
        channelName="general"
        open
        onOpenChange={vi.fn()}
        loading
        onJump={vi.fn()}
        onUnpin={vi.fn()}
      />,
    );
    expect(screen.getByText('Loading pinned messages')).toBeInTheDocument();

    rerender(
      <PinnedMessages
        channelName="general"
        open
        onOpenChange={vi.fn()}
        error
        onJump={vi.fn()}
        onUnpin={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Pinned messages could not be loaded.',
    );

    rerender(
      <PinnedMessages
        channelName="general"
        open
        onOpenChange={vi.fn()}
        messages={[]}
        onJump={vi.fn()}
        onUnpin={vi.fn()}
      />,
    );
    expect(
      screen.getByText('No pinned messages in #general yet.'),
    ).toBeInTheDocument();
  });
});

describe('pinnedPreview', () => {
  it('describes messages without text by what they carry', () => {
    expect(pinnedPreview(rules)).toBe('Raid rules');
    expect(
      pinnedPreview(
        pinned('e', [
          {
            type: 'event',
            eventId: 'e1',
            name: 'Raid night',
            description: '',
            startsAt: '2026-12-12T20:00:00.000Z',
            durationMinutes: 60,
            maxSlots: 5,
          },
        ]),
      ),
    ).toBe('Event: Raid night');
    const image = {
      type: 'image' as const,
      url: '',
      contentType: 'image/png',
      size: 1,
    };
    expect(pinnedPreview(pinned('i', [image]))).toBe('1 image');
    expect(pinnedPreview(pinned('i', [image, image]))).toBe('2 images');
    expect(
      pinnedPreview(
        pinned('f', [
          image,
          {
            type: 'attachment',
            url: '',
            filename: 'roster.pdf',
            contentType: 'application/pdf',
            size: 1,
          },
        ]),
      ),
    ).toBe('roster.pdf');
  });
});
