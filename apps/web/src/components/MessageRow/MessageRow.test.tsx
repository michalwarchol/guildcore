import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Message } from '../../api/messages';
import type { MenuOption } from '../MenuButton/MenuButton';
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
  };
}

describe('MessageRow', () => {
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
});
