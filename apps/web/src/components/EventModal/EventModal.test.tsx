import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventQueryKey } from '../../api/event-cache';
import type { EventDetails } from '../../api/events';
import { messagesQueryKey } from '../../api/messages';
import { EventModal } from './EventModal';

const channelId = 'channel-1';

function readBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(
    typeof init?.body === 'string' ? init.body : '{}',
  ) as Record<string, unknown>;
}

function created(body: Record<string, unknown>) {
  return {
    event: {
      id: 'event-1',
      guildId: 'guild-1',
      channelId,
      messageId: 'message-1',
      creator: { id: 'me', username: 'me', displayName: 'Me', avatarUrl: null },
      name: body.name,
      description: body.description,
      startsAt: body.startsAt,
      durationMinutes: body.durationMinutes,
      endsAt: body.startsAt,
      maxSlots: body.maxSlots,
      participants: [],
      createdAt: '2026-12-11T12:00:00.000Z',
    },
    message: {
      id: 'message-1',
      channelId,
      author: { id: 'me', username: 'me', displayName: 'Me', avatarUrl: null },
      clientMessageId: body.clientMessageId,
      kind: 'user',
      parts: [],
      createdAt: '2026-12-11T12:00:00.000Z',
      editedAt: null,
      deletedAt: null,
    },
  };
}

function renderModal(
  respond: (body: Record<string, unknown>) => Response,
  event?: EventDetails,
): {
  onClose: ReturnType<typeof vi.fn>;
  queryClient: QueryClient;
} {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  document.cookie = 'guildcore.csrf=token-1';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
      respond(readBody(init)),
    ),
  );
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <EventModal
        channelId={channelId}
        channelName="raids"
        event={event}
        open
        onClose={onClose}
      />
    </QueryClientProvider>,
  );
  return { onClose, queryClient };
}

function fillName(name: string): void {
  fireEvent.change(screen.getByLabelText('Event name'), {
    target: { value: name },
  });
}

describe('EventModal creating an event', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 12, 10));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts at the next whole hour and posts the event', async () => {
    const { onClose, queryClient } = renderModal((body) =>
      Response.json(created(body), { status: 201 }),
    );
    expect(screen.getByRole('dialog', { name: 'New event' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Time' })).toHaveValue('13:00');
    expect(
      screen.getByRole('button', { name: /^Date .*11.*2026/ }),
    ).toBeInTheDocument();

    fillName('  Raid night ');
    fireEvent.change(screen.getByLabelText(/Max slots/), {
      target: { value: '8' },
    });
    fireEvent.change(screen.getByLabelText(/Description/), {
      target: { value: 'Bring potions' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Duration: 1 h' }));
    fireEvent.click(screen.getByRole('option', { name: '2 h' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/api/v1/channels/${channelId}/events`),
      expect.objectContaining({ method: 'POST' }),
    );
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect(readBody(init)).toEqual({
      clientMessageId: expect.any(String),
      name: 'Raid night',
      description: 'Bring potions',
      startsAt: new Date(2026, 11, 11, 13, 0).toISOString(),
      durationMinutes: 120,
      maxSlots: 8,
    });
    expect(queryClient.getQueryData(eventQueryKey('event-1'))).toMatchObject({
      name: 'Raid night',
    });
    expect(queryClient.getQueryData(messagesQueryKey(channelId))).toMatchObject(
      { pages: [{ messages: [{ id: 'message-1' }] }] },
    );
  });

  it('validates before sending and focuses the first problem', async () => {
    renderModal(() => Response.json({}, { status: 500 }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Time' }), {
      target: { value: '11:00' },
    });
    fireEvent.blur(screen.getByRole('combobox', { name: 'Time' }));
    fireEvent.change(screen.getByLabelText(/Max slots/), {
      target: { value: '0' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));

    expect(await screen.findByText('Enter an event name.')).toBeInTheDocument();
    expect(
      screen.getByText('Choose a time in the future.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Enter a whole number from 1 to 100.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Event name')).toHaveFocus();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps the form open, shows the server error and retries with the same id', async () => {
    let attempt = 0;
    const { onClose } = renderModal((body) => {
      attempt += 1;
      return attempt === 1
        ? Response.json({ message: 'Too many' }, { status: 429 })
        : Response.json(created(body), { status: 201 });
    });
    fillName('Raid night');
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many events',
    );
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const ids = vi
      .mocked(fetch)
      .mock.calls.map(([, init]) => readBody(init).clientMessageId);
    expect(ids[0]).toBe(ids[1]);
  });

  it('maps server field errors onto the form', async () => {
    renderModal(() =>
      Response.json(
        { message: ['maxSlots must not be greater than 100'] },
        { status: 400 },
      ),
    );
    fillName('Raid night');
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));
    expect(
      await screen.findByText('maxSlots must not be greater than 100'),
    ).toBeInTheDocument();
  });
});

describe('EventModal updating an event', () => {
  const event: EventDetails = {
    id: 'event-1',
    channelId,
    name: 'Raid night',
    description: 'Bring potions',
    startsAt: new Date(2026, 11, 12, 20, 15, 30).toISOString(),
    durationMinutes: 75,
    maxSlots: 8,
  };

  function updated(changes: Record<string, unknown>): Response {
    return Response.json({
      event: { ...created({ ...event, ...changes }).event },
      message: null,
    });
  }

  function save(): void {
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 11, 12, 10));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts from the event and warns that sign-ups are reset', () => {
    renderModal(updated, event);
    expect(
      screen.getByRole('dialog', { name: 'Update event' }),
    ).toHaveAccessibleDescription(
      'Saving changes removes everyone except the host. They will need to sign up again.',
    );
    expect(screen.getByLabelText('Event name')).toHaveValue('Raid night');
    expect(screen.getByLabelText(/Description/)).toHaveValue('Bring potions');
    expect(screen.getByLabelText(/Max slots/)).toHaveValue(8);
    expect(screen.getByRole('combobox', { name: 'Time' })).toHaveValue('20:15');
    expect(
      screen.getByRole('button', { name: /^Date .*12.*2026/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Duration: 1 h 15 min' }),
    ).toBeInTheDocument();
  });

  it('sends only what was edited', async () => {
    const { onClose, queryClient } = renderModal(updated, event);
    fillName('Boss night');
    fireEvent.change(screen.getByLabelText(/Max slots/), {
      target: { value: '4' },
    });
    save();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toEqual(expect.stringContaining('/api/v1/events/event-1'));
    expect(init?.method).toBe('PATCH');
    expect(readBody(init)).toEqual({ name: 'Boss night', maxSlots: 4 });
    expect(queryClient.getQueryData(eventQueryKey('event-1'))).toMatchObject({
      name: 'Boss night',
      maxSlots: 4,
    });
  });

  it('sends the new start when the time changes', async () => {
    const { onClose } = renderModal(updated, event);
    const time = screen.getByRole('combobox', { name: 'Time' });
    fireEvent.change(time, { target: { value: '21:00' } });
    fireEvent.blur(time);
    save();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(readBody(vi.mocked(fetch).mock.calls[0][1])).toEqual({
      startsAt: new Date(2026, 11, 12, 21, 0).toISOString(),
    });
  });

  it('closes without a request when nothing changed', async () => {
    const { onClose } = renderModal(updated, event);
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [403, 'You cannot update this event.'],
    [404, 'This event no longer exists.'],
    [409, 'This event has already started.'],
  ])('explains a %i and stays open', async (status, text) => {
    const { onClose } = renderModal(
      () => Response.json({ message: 'nope' }, { status }),
      event,
    );
    fillName('Boss night');
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(onClose).not.toHaveBeenCalled();
  });
});
