import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GuildEvent } from '../../api/events';
import type { EventPart, MessageAuthor } from '../../api/messages';
import { EventCard } from './EventCard';

const NOW = new Date('2026-12-11T12:00:00.000Z');

const part: EventPart = {
  type: 'event',
  eventId: 'event-1',
  name: 'Raid night',
  description: 'Bring potions',
  startsAt: '2026-12-12T20:00:00.000Z',
  durationMinutes: 120,
  maxSlots: 3,
};

function person(id: string): MessageAuthor {
  return { id, username: id, displayName: `Player ${id}`, avatarUrl: null };
}

function live(
  participants: string[],
  overrides: Partial<GuildEvent> = {},
): GuildEvent {
  return {
    id: 'event-1',
    guildId: 'guild-1',
    channelId: 'channel-1',
    messageId: 'message-1',
    creator: person('host'),
    name: part.name,
    description: part.description,
    startsAt: part.startsAt,
    durationMinutes: part.durationMinutes,
    endsAt: '2026-12-12T22:00:00.000Z',
    maxSlots: part.maxSlots,
    participants: participants.map(person),
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('EventCard', () => {
  it('shows the event details and who is going', () => {
    render(
      <EventCard
        part={part}
        event={live(['host', 'me'])}
        currentUserId="me"
        now={NOW}
        onJoinChange={vi.fn()}
      />,
    );
    const card = screen.getByRole('region', { name: 'Raid night' });
    expect(within(card).getByText('Upcoming')).toBeInTheDocument();
    expect(within(card).getByText('2 h')).toBeInTheDocument();
    expect(within(card).getByText('2 / 3')).toBeInTheDocument();
    // Once as the host, once in the list of who is going.
    expect(within(card).getAllByText('Player host')).toHaveLength(2);
    expect(within(card).getByText('Bring potions')).toBeInTheDocument();
    const going = within(card).getByRole('list', { name: 'Going' });
    expect(within(going).getAllByRole('listitem')).toHaveLength(2);
    expect(within(card).getByRole('checkbox', { name: 'Going' })).toBeChecked();
  });

  it('joins and leaves through the checkbox', () => {
    const onJoinChange = vi.fn();
    const { rerender } = render(
      <EventCard
        part={part}
        event={live(['host'])}
        currentUserId="me"
        now={NOW}
        onJoinChange={onJoinChange}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Going' }));
    expect(onJoinChange).toHaveBeenLastCalledWith(true);

    rerender(
      <EventCard
        part={part}
        event={live(['host', 'me'])}
        currentUserId="me"
        now={NOW}
        onJoinChange={onJoinChange}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Going' }));
    expect(onJoinChange).toHaveBeenLastCalledWith(false);
  });

  it('disables joining a full event but lets a participant leave it', () => {
    const { rerender } = render(
      <EventCard
        part={part}
        event={live(['host', 'a', 'b'])}
        currentUserId="me"
        now={NOW}
        onJoinChange={vi.fn()}
      />,
    );
    const box = screen.getByRole('checkbox', { name: 'Going' });
    expect(box).toBeDisabled();
    expect(box).toHaveAccessibleDescription('This event is full');
    expect(screen.getByText('Full')).toBeInTheDocument();

    rerender(
      <EventCard
        part={part}
        event={live(['host', 'a', 'me'])}
        currentUserId="me"
        now={NOW}
        onJoinChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('checkbox', { name: 'Going' })).toBeEnabled();
  });

  it('marks live and ended events and locks ended ones', () => {
    const { rerender } = render(
      <EventCard
        part={part}
        event={live(['host'])}
        now={new Date('2026-12-12T21:00:00.000Z')}
        onJoinChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Live')).toBeInTheDocument();

    rerender(
      <EventCard
        part={part}
        event={live(['host'])}
        now={new Date('2026-12-12T22:00:00.000Z')}
        onJoinChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Ended')).toBeInTheDocument();
    const box = screen.getByRole('checkbox', { name: 'Going' });
    expect(box).toBeDisabled();
    expect(box).toHaveAccessibleDescription('This event has ended');
  });

  it('summarises extra participants and shows errors', () => {
    render(
      <EventCard
        part={{ ...part, maxSlots: 10 }}
        event={live(['host', 'a', 'b', 'c', 'd', 'e', 'f'], { maxSlots: 10 })}
        now={NOW}
        error="This event is full or has ended."
        onJoinChange={vi.fn()}
      />,
    );
    expect(screen.getByText('and 2 more')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This event is full or has ended.',
    );
  });

  it('renders the snapshot without live data and cannot be joined', () => {
    render(<EventCard part={part} now={NOW} />);
    expect(screen.getByText('3 max')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Going' })).toBeDisabled();
  });
});
