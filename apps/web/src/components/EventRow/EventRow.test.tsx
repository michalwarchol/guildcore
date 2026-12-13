import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GuildEvent } from '../../api/events';
import { EventRow } from './EventRow';

const event: GuildEvent = {
  id: 'event-1',
  guildId: 'guild-1',
  channelId: 'channel-1',
  messageId: 'message-1',
  creator: {
    id: 'host',
    username: 'host',
    displayName: 'Host',
    avatarUrl: null,
  },
  name: 'Raid night',
  description: '',
  startsAt: '2026-12-12T20:00:00.000Z',
  durationMinutes: 60,
  endsAt: '2026-12-12T21:00:00.000Z',
  maxSlots: 5,
  participants: [
    { id: 'host', username: 'host', displayName: 'Host', avatarUrl: null },
    { id: 'me', username: 'me', displayName: 'Me', avatarUrl: null },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
};

describe('EventRow', () => {
  it('shows the channel, slots and whether you are going', () => {
    render(
      <EventRow
        event={event}
        channelName="raids"
        currentUserId="me"
        now={new Date('2026-12-11T12:00:00.000Z')}
      />,
    );
    expect(screen.getByText('Raid night')).toBeInTheDocument();
    expect(screen.getByText(/#raids/)).toBeInTheDocument();
    expect(
      screen.getByText('slots taken', { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText('Going')).toBeInTheDocument();
    expect(screen.queryByText('Live')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions for Raid night' }),
    ).not.toBeInTheDocument();
  });

  it('marks a running event and offers its actions', () => {
    const onClick = vi.fn();
    render(
      <EventRow
        event={event}
        now={new Date('2026-12-12T20:30:00.000Z')}
        options={[{ id: 'remove', label: 'Remove event', onClick }]}
      />,
    );
    expect(screen.getByText('Live')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Actions for Raid night' }),
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove event' }));
    expect(onClick).toHaveBeenCalled();
  });
});
