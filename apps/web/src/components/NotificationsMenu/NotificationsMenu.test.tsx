import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { AppNotification } from '../../api/notifications';
import {
  eventUpdatedNotification,
  joinedNotification,
  promotedNotification,
} from '../NotificationRow/fixtures';
import { NotificationsMenu } from './NotificationsMenu';

const notifications: AppNotification[] = [
  eventUpdatedNotification,
  promotedNotification,
  { ...joinedNotification, read: true },
];

type HarnessProps = Partial<React.ComponentProps<typeof NotificationsMenu>>;

function Harness(props: HarnessProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p>Outside</p>
      <NotificationsMenu
        open={open}
        onOpenChange={setOpen}
        notifications={notifications}
        unreadCount={2}
        onSelect={vi.fn()}
        {...props}
      />
    </>
  );
}

describe('NotificationsMenu', () => {
  it('shows the unread count on the bell', () => {
    const { rerender } = render(<Harness />);
    expect(
      screen.getByRole('button', { name: 'Notifications, 2 unread' }),
    ).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();

    rerender(<Harness unreadCount={150} />);
    expect(screen.getByText('99+')).toBeInTheDocument();

    rerender(<Harness unreadCount={0} />);
    expect(
      screen.getByRole('button', { name: 'Notifications' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('opens the list and closes on Escape or a click outside', () => {
    render(<Harness />);
    const bell = screen.getByRole('button', { name: /Notifications/ });

    fireEvent.click(bell);
    expect(bell).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByRole('dialog', { name: 'Notifications' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getAllByRole('img', { name: 'Unread' })).toHaveLength(2);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bell).toHaveFocus();

    fireEvent.click(bell);
    fireEvent.pointerDown(screen.getByText('Outside'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps highlighted entries marked as new', () => {
    render(
      <Harness
        notifications={notifications.map((entry) => ({ ...entry, read: true }))}
        highlightedIds={new Set([eventUpdatedNotification.id])}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));
    expect(screen.getAllByRole('img', { name: 'Unread' })).toHaveLength(1);
  });

  it('closes and hands over the chosen entry', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /Notifications/ }));

    fireEvent.click(screen.getByRole('button', { name: /You joined/ }));

    expect(onSelect).toHaveBeenCalledWith({
      ...joinedNotification,
      read: true,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows loading, error and empty states', () => {
    const { rerender } = render(
      <NotificationsMenu
        open
        onOpenChange={vi.fn()}
        unreadCount={0}
        loading
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByText('Loading notifications')).toBeInTheDocument();

    rerender(
      <NotificationsMenu
        open
        onOpenChange={vi.fn()}
        unreadCount={0}
        error
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Notifications could not be loaded.',
    );

    rerender(
      <NotificationsMenu
        open
        onOpenChange={vi.fn()}
        notifications={[]}
        unreadCount={0}
        onSelect={vi.fn()}
      />,
    );
    expect(
      screen.getByText('You have no notifications yet.'),
    ).toBeInTheDocument();
  });

  it('loads older notifications on request', () => {
    const onLoadMore = vi.fn();
    const { rerender } = render(
      <NotificationsMenu
        open
        onOpenChange={vi.fn()}
        notifications={notifications}
        unreadCount={0}
        hasMore
        onLoadMore={onLoadMore}
        onSelect={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
    expect(onLoadMore).toHaveBeenCalledOnce();

    rerender(
      <NotificationsMenu
        open
        onOpenChange={vi.fn()}
        notifications={notifications}
        unreadCount={0}
        hasMore
        loadingMore
        onLoadMore={onLoadMore}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Loading' })).toBeDisabled();
  });
});
