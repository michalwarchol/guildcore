import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../../api/messages';
import type { MenuOption } from '../MenuButton/MenuButton';
import { mentionMembers } from './mention-text';
import { MessageRow } from './MessageRow';
import styles from './MessageRow.module.scss';

function message(text: string): Message {
  return {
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
    parts: [{ type: 'text', text }],
    createdAt: '2026-12-03T15:04:00.000Z',
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

const eventPart = {
  type: 'event' as const,
  eventId: 'event-1',
  name: 'Raid night',
  description: 'Bring potions',
  startsAt: '2030-12-12T20:00:00.000Z',
  durationMinutes: 90,
  maxSlots: 5,
};

describe('MessageRow', () => {
  it('shows the posted event card, or a live one when given', () => {
    const eventMessage = { ...message(''), parts: [eventPart] };
    const { rerender } = render(
      <MessageRow message={eventMessage} showAuthor />,
    );
    expect(
      screen.getByRole('region', { name: 'Raid night' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Bring potions')).toBeInTheDocument();

    const renderEvent = vi.fn(() => <p>Live card</p>);
    rerender(
      <MessageRow
        message={eventMessage}
        showAuthor
        renderEvent={renderEvent}
      />,
    );
    expect(screen.getByText('Live card')).toBeInTheDocument();
    expect(renderEvent).toHaveBeenCalledWith(eventPart, eventMessage);

    rerender(
      <MessageRow
        message={{
          ...eventMessage,
          parts: [],
          deletedAt: '2026-12-03T16:00:00.000Z',
        }}
        showAuthor
        renderEvent={renderEvent}
      />,
    );
    expect(screen.queryByText('Live card')).not.toBeInTheDocument();
    expect(screen.getByText('Message deleted')).toBeInTheDocument();
  });

  it('shows the author, avatar, and timestamp on the first message of a run', () => {
    render(<MessageRow message={message('Hello')} showAuthor />);

    expect(screen.getByText('Rowan Ash')).toBeInTheDocument();
    expect(screen.getByText('RA')).toBeInTheDocument();
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(screen.getByRole('time')).toHaveAttribute(
      'dateTime',
      '2026-12-03T15:04:00.000Z',
    );
  });

  it('names a deleted account as a deleted user', () => {
    render(
      <MessageRow
        message={{ ...message('Farewell'), author: null }}
        showAuthor
      />,
    );

    expect(screen.getByText('Deleted user')).toBeInTheDocument();
    expect(screen.getByText('Farewell')).toBeInTheDocument();
  });

  it('hides the avatar, name, and timestamp on a continuation', () => {
    render(<MessageRow message={message('Again')} showAuthor={false} />);

    expect(screen.queryByText('Rowan Ash')).not.toBeInTheDocument();
    expect(screen.queryByText('RA')).not.toBeInTheDocument();
    expect(screen.getByText('Again')).toBeInTheDocument();
    expect(screen.queryByRole('time')).not.toBeInTheDocument();
  });

  it('renders message text as plain text', () => {
    const payload = '<img src=x onerror=alert(1)>';
    const { container } = render(
      <MessageRow message={message(payload)} showAuthor />,
    );

    expect(screen.getByText(payload)).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('replaces a deleted message with a tombstone', () => {
    render(
      <MessageRow
        message={{
          ...message('secret'),
          parts: [],
          deletedAt: '2026-12-03T16:00:00.000Z',
        }}
        showAuthor
      />,
    );

    expect(screen.getByText('Message deleted')).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Actions for message/ }),
    ).not.toBeInTheDocument();
  });

  it('runs the chosen action from the message menu', () => {
    const onEdit = vi.fn();
    const menu: MenuOption[] = [{ id: 'edit', label: 'Edit', onClick: onEdit }];
    render(<MessageRow message={message('Hello')} showAuthor options={menu} />);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Actions for message from Rowan Ash',
      }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));

    expect(onEdit).toHaveBeenCalledWith('edit');
  });

  it('marks the message that is being edited', () => {
    render(<MessageRow message={message('Hello')} showAuthor editing />);

    expect(screen.getByRole('article')).toHaveClass(styles.editing);
  });
  it('shows images as links and attachments as download cards', () => {
    render(
      <MessageRow
        message={{
          ...message('Tonight'),
          parts: [
            { type: 'text', text: 'Tonight' },
            {
              type: 'image',
              url: 'https://files.example/map',
              contentType: 'image/png',
              size: 100,
            },
            {
              type: 'attachment',
              url: 'https://files.example/plan',
              filename: 'plan.pdf',
              contentType: 'application/pdf',
              size: 1434,
            },
          ],
        }}
        showAuthor
      />,
    );

    const image = screen.getByRole('img', { name: 'Image 1 from Rowan Ash' });
    expect(image).toHaveAttribute('src', 'https://files.example/map');
    expect(image.closest('a')).toHaveAttribute(
      'href',
      'https://files.example/map',
    );
    expect(image.closest('a')).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: 'plan.pdf' })).toHaveAttribute(
      'download',
      'plan.pdf',
    );
    expect(screen.getByText('1.4 KB · application/pdf')).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it('keeps the same image element when its signed URL is refreshed', () => {
    const withImage = (url: string): Message => ({
      ...message('Tonight'),
      parts: [{ type: 'image', url, contentType: 'image/png', size: 100 }],
    });
    const { rerender } = render(
      <MessageRow
        message={withImage('https://files.example/map?sig=1')}
        showAuthor
      />,
    );
    const before = screen.getByRole('img', { name: 'Image 1 from Rowan Ash' });

    rerender(
      <MessageRow
        message={withImage('https://files.example/map?sig=2')}
        showAuthor
      />,
    );

    const after = screen.getByRole('img', { name: 'Image 1 from Rowan Ash' });
    expect(after).toBe(before);
    expect(after).toHaveAttribute('src', 'https://files.example/map?sig=2');
  });

  it('renders a file-only message without an empty text line', () => {
    const { container } = render(
      <MessageRow
        message={{
          ...message(''),
          editedAt: '2026-12-03T15:10:00.000Z',
          parts: [
            {
              type: 'attachment',
              url: 'https://files.example/plan',
              filename: 'plan.pdf',
              contentType: 'application/pdf',
              size: 10,
            },
          ],
        }}
        showAuthor
      />,
    );

    expect(container.querySelector(`.${styles.text}`)).toBeNull();
    expect(screen.getByText('edited')).toBeInTheDocument();
  });

  it('shows pending files without links', () => {
    render(
      <MessageRow
        message={{
          ...message(''),
          pending: true,
          parts: [
            { type: 'image', url: '', contentType: 'image/png', size: 10 },
            {
              type: 'attachment',
              url: '',
              filename: 'plan.pdf',
              contentType: 'application/pdf',
              size: 10,
            },
          ],
        }}
        showAuthor
      />,
    );

    expect(
      screen.getByRole('img', { name: 'Uploading image 1' }),
    ).toBeInTheDocument();
    expect(screen.getByText('plan.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('hides files on a deleted message', () => {
    render(
      <MessageRow
        message={{
          ...message(''),
          deletedAt: '2026-12-03T16:00:00.000Z',
          parts: [
            {
              type: 'image',
              url: 'https://files.example/map',
              contentType: 'image/png',
              size: 10,
            },
          ],
        }}
        showAuthor
      />,
    );

    expect(screen.getByText('Message deleted')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('marks the author with their tier, and stays neutral without one', () => {
    const { container, rerender } = render(
      <MessageRow message={message('Hi')} showAuthor authorTier="moderator" />,
    );

    expect(container.querySelectorAll('[data-tier="moderator"]')).toHaveLength(
      2,
    );
    expect(screen.getByRole('article')).toHaveTextContent(
      'Rowan Ash, Moderator',
    );

    rerender(<MessageRow message={message('Hi')} showAuthor />);
    expect(container.querySelector('[data-tier]')).toBeNull();
  });

  it('marks a pinned message in its header, or after a continuation', () => {
    const pinned = {
      ...message('Hi'),
      pinnedAt: '2026-12-03T16:00:00.000Z',
    };
    const { rerender } = render(<MessageRow message={pinned} showAuthor />);
    expect(screen.getByText('Pinned')).toBeInTheDocument();

    rerender(<MessageRow message={pinned} showAuthor={false} />);
    expect(screen.getByText('Pinned')).toBeInTheDocument();

    rerender(<MessageRow message={message('Hi')} showAuthor />);
    expect(screen.queryByText('Pinned')).not.toBeInTheDocument();
  });

  it('can be found and focused by id, and highlighted after a jump', () => {
    const { rerender } = render(
      <MessageRow message={message('Hi')} showAuthor />,
    );
    const row = screen.getByRole('article');
    expect(row).toHaveAttribute('data-message-id', 'message-1');
    expect(row).toHaveAttribute('tabindex', '-1');
    expect(row).not.toHaveClass(styles.highlighted);

    rerender(<MessageRow message={message('Hi')} showAuthor highlighted />);
    expect(row).toHaveClass(styles.highlighted);
  });

  describe('mentions', () => {
    const ROWAN = '11111111-1111-4111-8111-111111111111';
    const MINA = '22222222-2222-4222-8222-222222222222';
    const GONE = '99999999-9999-4999-8999-999999999999';
    const members = mentionMembers([
      { id: ROWAN, username: 'rowan', displayName: 'Rowan Ash' },
      { id: MINA, username: 'mina', displayName: 'Mina Cole' },
    ]);

    it('shows the reader in gold and others in blue, by display name', () => {
      render(
        <MessageRow
          message={message(`gg <@${ROWAN}> and <@${MINA}>!`)}
          showAuthor
          currentUserId={ROWAN}
          mentionMembers={members}
        />,
      );

      const self = screen.getByText('@Rowan Ash');
      const other = screen.getByText('@Mina Cole');
      expect(self).toHaveClass(styles.mention, styles.mentionSelf);
      expect(other).toHaveClass(styles.mention, styles.mentionOther);
      expect(other).not.toHaveClass(styles.mentionSelf);
      expect(self.closest('p')).toHaveTextContent(
        'gg @Rowan Ash and @Mina Cole!',
      );
    });

    it('shows the same mention in blue to anyone else', () => {
      render(
        <MessageRow
          message={message(`gg <@${ROWAN}>`)}
          showAuthor
          currentUserId={MINA}
          mentionMembers={members}
        />,
      );
      expect(screen.getByText('@Rowan Ash')).toHaveClass(styles.mentionOther);
    });

    it('names a mention of someone no longer here as unknown', () => {
      render(
        <MessageRow
          message={message(`ask <@${GONE}>`)}
          showAuthor
          currentUserId={ROWAN}
          mentionMembers={members}
        />,
      );
      expect(screen.getByText('@unknown-member')).toHaveClass(
        styles.mentionOther,
      );
    });
  });
});
