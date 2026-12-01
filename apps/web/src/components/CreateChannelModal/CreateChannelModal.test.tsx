import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateChannelModal } from './CreateChannelModal';

const tags = [
  { slug: 'cs2', name: 'Counter-Strike 2' },
  { slug: 'dota2', name: 'Dota 2' },
];

const channel = {
  id: 'channel-1',
  guildId: 'guild-1',
  sectionId: null,
  name: 'raid',
  type: 'voice',
  emoji: '🎧',
  gameTag: 'cs2',
  position: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderModal(onClose = vi.fn()): ReturnType<typeof vi.fn> {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <CreateChannelModal guildId="guild-1" open onClose={onClose} />
    </QueryClientProvider>,
  );
  return onClose;
}

function requestUrl(input: RequestInfo): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

describe('CreateChannelModal', () => {
  afterEach(() => {
    document.cookie = 'guildcore.csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('does not send a channel without a name and emoji', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo, init?: RequestInit) => Promise<Response>
    >(async () => Response.json(tags));
    vi.stubGlobal('fetch', fetchMock);
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Create channel' }));

    expect(
      await screen.findByText('Enter a channel name.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Choose an emoji.')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some((call) => call[1]?.method === 'POST'),
    ).toBe(false);
  });

  it('posts the channel with the chosen emoji and game', async () => {
    document.cookie = 'guildcore.csrf=token-1';
    const fetchMock = vi.fn<
      (input: RequestInfo, init?: RequestInit) => Promise<Response>
    >(async (input: RequestInfo, init?: RequestInit) => {
      if (!requestUrl(input).endsWith('/channels')) {
        return Response.json(tags);
      }
      return Response.json(channel, {
        status: init?.method === 'POST' ? 201 : 200,
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const onClose = renderModal();

    fireEvent.change(screen.getByLabelText('Channel name'), {
      target: { value: 'raid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Channel type: Text' }));
    fireEvent.click(screen.getByRole('option', { name: 'Voice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    fireEvent.click(screen.getByRole('option', { name: '🎧' }));
    const game = await screen.findByRole('button', { name: 'Game: No game' });
    await waitFor(() => {
      expect(game).toBeEnabled();
    });
    fireEvent.click(game);
    fireEvent.click(screen.getByRole('option', { name: 'Counter-Strike 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create channel' }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    const post = fetchMock.mock.calls.find(
      (call) => call[1]?.method === 'POST',
    );
    expect(requestUrl(post?.[0] ?? '')).toContain(
      '/api/v1/guilds/guild-1/channels',
    );
    expect(post?.[1]?.body).toBe(
      JSON.stringify({
        name: 'raid',
        type: 'voice',
        emoji: '🎧',
        gameTag: 'cs2',
      }),
    );
  });
});
