import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guildEventsQueryKey } from '../../api/event-cache';
import type { GuildEvent } from '../../api/events';
import { channelTree, guildEvent, guildId, memberList } from './event-fixtures';
import { EventSection } from './EventSection';

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

function renderSection({
  events,
  canManage = false,
  currentUserId = 'ada',
  removeStatus = 204,
}: {
  events: GuildEvent[] | null;
  canManage?: boolean;
  currentUserId?: string;
  removeStatus?: number;
}): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  document.cookie = 'guildcore.csrf=token-1';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'DELETE') {
        return removeStatus === 204
          ? new Response(null, { status: 204 })
          : Response.json({ message: 'nope' }, { status: removeStatus });
      }
      if (method === 'PATCH') {
        const changes = JSON.parse(
          typeof init?.body === 'string' ? init.body : '{}',
        ) as Partial<GuildEvent>;
        return Response.json({
          event: { ...events?.[0], ...changes },
          message: null,
        });
      }
      if (url.endsWith('/events')) {
        return events
          ? Response.json(events)
          : Response.json({ message: 'nope' }, { status: 500 });
      }
      if (url.endsWith('/channels')) {
        return Response.json(channelTree);
      }
      if (url.endsWith('/members')) {
        return Response.json(memberList(canManage));
      }
      return Response.json({ message: 'missing' }, { status: 404 });
    }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <EventSection guildId={guildId} currentUserId={currentUserId} />
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('EventSection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists upcoming events with their channel and hides ended ones', async () => {
    renderSection({
      events: [
        guildEvent('ended', {
          name: 'Yesterday',
          startsAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
          durationMinutes: 60,
        }),
        guildEvent('next', { name: 'Raid night' }),
      ],
    });
    expect(await screen.findByText('Raid night')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Events' })).toBeInTheDocument();
    expect(await screen.findByText(/#raids/)).toBeInTheDocument();
    expect(screen.queryByText('Yesterday')).not.toBeInTheDocument();
  });

  it('shows empty and error states', async () => {
    renderSection({ events: [] });
    expect(await screen.findByText('No upcoming events')).toBeInTheDocument();
  });

  it('reports a failed load', async () => {
    renderSection({ events: null });
    expect(
      await screen.findByText('Events could not be loaded.'),
    ).toBeInTheDocument();
  });

  it('only offers actions to the creator or a manager', async () => {
    renderSection({
      events: [
        guildEvent('mine', {
          name: 'My event',
          creator: {
            id: 'ada',
            username: 'ada',
            displayName: 'Ada',
            avatarUrl: null,
          },
        }),
        guildEvent('theirs', { name: 'Their event' }),
      ],
    });
    expect(
      await screen.findByRole('button', { name: 'Actions for My event' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions for Their event' }),
    ).not.toBeInTheDocument();
  });

  it('updates an event from its row', async () => {
    renderSection({
      events: [guildEvent('theirs', { name: 'Their event' })],
      canManage: true,
    });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Their event' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Update event' }));
    expect(screen.getByRole('dialog', { name: 'Update event' })).toBeVisible();
    const name = screen.getByLabelText('Event name');
    expect(name).toHaveValue('Their event');
    fireEvent.change(name, { target: { value: 'Boss night' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Boss night')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/events/theirs'),
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ name: 'Boss night' }),
      }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cannot update an event that is live', async () => {
    renderSection({
      events: [
        guildEvent('live', {
          name: 'Live event',
          startsAt: new Date(Date.now() - 60_000).toISOString(),
        }),
      ],
      canManage: true,
    });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Live event' }),
    );
    expect(
      screen.getByRole('menuitem', { name: 'Remove event' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Update event' }),
    ).not.toBeInTheDocument();
  });

  it('removes an event after confirmation as a manager', async () => {
    const queryClient = renderSection({
      events: [guildEvent('theirs', { name: 'Their event' })],
      canManage: true,
    });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Their event' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove event' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove event' }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/events/theirs'),
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(queryClient.getQueryData(guildEventsQueryKey(guildId))).toEqual([]);
    expect(screen.getByText('No upcoming events')).toBeInTheDocument();
  });

  it('keeps the dialog open with an error when removal fails', async () => {
    renderSection({
      events: [guildEvent('theirs', { name: 'Their event' })],
      canManage: true,
      removeStatus: 500,
    });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions for Their event' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove event' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove event' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Event could not be removed.',
    );
    expect(screen.getByRole('dialog', { name: 'Remove event' })).toBeVisible();
  });
});
