import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateGuildModal } from './CreateGuildModal';

const guild = {
  id: 'guild-1',
  name: 'Night Raid',
  description: 'Weeknight group',
  iconUrl: null,
  ownerId: 'user-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderModal(onCreated = vi.fn()): ReturnType<typeof vi.fn> {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <CreateGuildModal open onClose={() => undefined} onCreated={onCreated} />
    </QueryClientProvider>,
  );
  return onCreated;
}

describe('CreateGuildModal', () => {
  afterEach(() => {
    document.cookie = 'guildcore.csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('does not send a guild without a name', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Create guild' }));

    expect(await screen.findByText('Enter a guild name.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts multipart form data with the csrf token', async () => {
    document.cookie = 'guildcore.csrf=token-1';
    const fetchMock = vi.fn<
      (input: RequestInfo, init?: RequestInit) => Promise<Response>
    >(async () => Response.json(guild, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const onCreated = renderModal();

    fireEvent.change(screen.getByLabelText('Guild name'), {
      target: { value: 'Night Raid' },
    });
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: 'Weeknight group' },
    });
    const file = new File(['png'], 'icon.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Guild icon'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create guild' }));

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'guild-1', name: 'Night Raid' }),
      );
    });
    const init = fetchMock.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(headers.get('X-CSRF-Token')).toBe('token-1');
    expect(headers.get('Content-Type')).toBeNull();
    expect(init?.body).toBeInstanceOf(FormData);
    const body = init?.body as FormData;
    expect(body.get('name')).toBe('Night Raid');
    expect(body.get('description')).toBe('Weeknight group');
    expect(body.get('icon')).toBe(file);
  });

  it('rejects an icon that is not an image', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderModal();

    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText('Guild icon'), {
      target: { files: [file] },
    });
    fireEvent.change(screen.getByLabelText('Guild name'), {
      target: { value: 'Night Raid' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create guild' }));

    expect(
      screen.getByText('Use a JPEG, PNG, WebP, or GIF image.'),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
