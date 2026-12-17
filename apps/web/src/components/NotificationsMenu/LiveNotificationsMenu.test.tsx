import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NotificationPage } from '../../api/notifications';
import {
  eventUpdatedNotification,
  joinedNotification,
} from '../NotificationRow/fixtures';
import { LiveNotificationsMenu } from './LiveNotificationsMenu';

function respond(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

function renderMenu(onOpenNotification = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <LiveNotificationsMenu enabled onOpenNotification={onOpenNotification} />
    </QueryClientProvider>,
  );
  return { client };
}

describe('LiveNotificationsMenu', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('marks everything read on open but keeps it highlighted until closed', async () => {
    const page: NotificationPage = {
      notifications: [
        eventUpdatedNotification,
        { ...joinedNotification, read: true },
      ],
      unreadCount: 1,
      nextCursor: null,
    };
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      Promise.resolve(
        urlOf(input).endsWith('/notifications/read') && init?.method === 'POST'
          ? respond(null, 204)
          : respond(page),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderMenu();

    const bell = await screen.findByRole('button', {
      name: 'Notifications, 1 unread',
    });
    fireEvent.click(bell);

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Notifications' }),
      ).toBeInTheDocument(),
    );
    const markCall = fetchMock.mock.calls.find(([url]) =>
      urlOf(url).endsWith('/api/v1/notifications/read'),
    );
    const body = markCall?.[1]?.body;
    expect(JSON.parse(typeof body === 'string' ? body : '')).toEqual({
      throughId: eventUpdatedNotification.id,
    });
    // Still shown as new while the list is open.
    expect(screen.getAllByRole('img', { name: 'Unread' })).toHaveLength(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    expect(
      screen.queryByRole('img', { name: 'Unread' }),
    ).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.filter(([url]) =>
        urlOf(url).endsWith('/notifications/read'),
      ),
    ).toHaveLength(1);
  });

  it('hands over the chosen entry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          respond({
            notifications: [{ ...joinedNotification, read: true }],
            unreadCount: 0,
            nextCursor: null,
          }),
        ),
      ),
    );
    const onOpenNotification = vi.fn();
    renderMenu(onOpenNotification);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Notifications' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: /You joined/ }));

    expect(onOpenNotification).toHaveBeenCalledWith(
      expect.objectContaining({ id: joinedNotification.id }),
    );
  });
});
