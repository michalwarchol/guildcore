import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NotificationRow } from './NotificationRow';
import {
  eventUpdatedNotification,
  joinedNotification,
  promotedNotification,
} from './fixtures';

describe('NotificationRow', () => {
  it('opens an entry that leads somewhere', () => {
    const onSelect = vi.fn();
    render(
      <NotificationRow
        notification={eventUpdatedNotification}
        onSelect={onSelect}
      />,
    );
    const entry = screen.getByRole('button', {
      name: /Raid night, has been updated/,
    });
    expect(screen.getByText('Northwatch · #raids')).toBeInTheDocument();

    fireEvent.click(entry);

    expect(onSelect).toHaveBeenCalledWith(eventUpdatedNotification);
  });

  it('shows a role change as plain text', () => {
    render(
      <NotificationRow
        notification={promotedNotification}
        onSelect={vi.fn()}
      />,
    );
    expect(
      screen.getByText('Mina Cole promoted you to moderator in Ashen Keep'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('marks unread entries and can keep the mark once read', () => {
    const { rerender } = render(
      <NotificationRow notification={joinedNotification} />,
    );
    expect(screen.getByRole('img', { name: 'Unread' })).toBeInTheDocument();

    rerender(
      <NotificationRow notification={{ ...joinedNotification, read: true }} />,
    );
    expect(
      screen.queryByRole('img', { name: 'Unread' }),
    ).not.toBeInTheDocument();

    rerender(
      <NotificationRow
        notification={{ ...joinedNotification, read: true }}
        unread
      />,
    );
    expect(screen.getByRole('img', { name: 'Unread' })).toBeInTheDocument();
  });
});
