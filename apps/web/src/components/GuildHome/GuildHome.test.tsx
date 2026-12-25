import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unreadMentionsQueryKey } from '../../api/mentions';
import {
  channelTree,
  guildEvent,
  guildId,
} from '../EventSection/event-fixtures';
import { GuildHome } from './GuildHome';
import {
  guild,
  mention,
  playing,
  readEntry,
  seedHall,
  textChannel,
  user,
  type HallData,
} from './guild-home-fixtures';

const onOpenChannel = vi.fn();
const onInvite = vi.fn();

function renderHall(data: HallData, mentionsFail = false): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  seedHall(queryClient, data);
  if (mentionsFail) {
    queryClient.removeQueries({ queryKey: unreadMentionsQueryKey(guildId) });
  }
  render(
    <QueryClientProvider client={queryClient}>
      <GuildHome
        guild={guild}
        user={user}
        onOpenChannel={onOpenChannel}
        onInvite={onInvite}
      />
    </QueryClientProvider>,
  );
}

describe('GuildHome', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ message: 'nope' }, { status: 500 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('greets the user and offers a channel when all is quiet', () => {
    renderHall({});
    expect(
      screen.getByRole('heading', { level: 1, name: 'Ashen Keep' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Good \w+, Ada Member$/)).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: 'All is quiet in the hall' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Open #raids' }));
    expect(onOpenChannel).toHaveBeenCalledWith('channel-1');
  });

  it('highlights a mention and keeps the rest in cards', () => {
    renderHall({
      tree: {
        ...channelTree,
        channels: [textChannel('raids', 'raids'), textChannel('loot', 'loot')],
      },
      events: [guildEvent('raid', { name: 'Raid night' })],
      mentions: [mention('raids', 2)],
      readState: [readEntry('loot', '2026-12-02T00:00:00.000Z')],
      steam: [playing('ada', 'Dota 2')],
    });
    const highlight = screen.getByRole('region', {
      name: 'You were mentioned 2 times in #raids',
    });
    fireEvent.click(
      within(highlight).getByRole('button', { name: 'Go to the message' }),
    );
    expect(onOpenChannel).toHaveBeenLastCalledWith('raids', 'mention-raids');

    const missed = screen.getByRole('region', { name: 'What you missed' });
    const [row, ...others] = within(missed).getAllByRole('button');
    expect(others).toHaveLength(0);
    expect(row).toHaveTextContent('lootNew messages');
    fireEvent.click(row);
    expect(onOpenChannel).toHaveBeenLastCalledWith('loot', undefined);

    expect(
      within(screen.getByRole('region', { name: 'Next event' })).getByText(
        'Raid night',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Playing now' })).getByText(
        'Dota 2',
      ),
    ).toBeInTheDocument();
  });

  it('highlights an event that starts soon, without repeating it', () => {
    renderHall({
      events: [
        guildEvent('raid', {
          name: 'Raid night',
          startsAt: new Date(Date.now() + 40 * 60_000).toISOString(),
        }),
      ],
    });
    const highlight = screen.getByRole('region', {
      name: 'Raid night starts in 40 min',
    });
    expect(
      within(highlight).getByRole('checkbox', { name: /Going/ }),
    ).toBeEnabled();
    expect(screen.queryByRole('region', { name: 'Next event' })).toBeNull();
  });

  it('limits the missed channels it lists', () => {
    const channels = Array.from({ length: 8 }, (_, index) =>
      textChannel(`c${index}`, `channel-${index}`),
    );
    renderHall({
      tree: { ...channelTree, channels },
      readState: channels.map(({ id }) =>
        readEntry(id, '2026-12-02T00:00:00.000Z'),
      ),
    });
    const missed = screen.getByRole('region', { name: 'What you missed' });
    expect(within(missed).getAllByRole('button')).toHaveLength(5);
    expect(within(missed).getByText('and 2 more')).toBeInTheDocument();
  });

  it('does not claim it is quiet when mentions failed to load', async () => {
    renderHall({}, true);
    expect(screen.getByText('Loading the guild hall')).toBeInTheDocument();
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
    expect(screen.queryByText('All is quiet in the hall')).toBeNull();
  });

  it('guides managers through an empty guild', () => {
    renderHall({ tree: { ...channelTree, channels: [] } });
    fireEvent.click(screen.getByRole('button', { name: 'Invite people' }));
    expect(onInvite).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Create a channel' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('lets other members of an empty guild invite people only', () => {
    renderHall({ tree: { canManage: false, sections: [], channels: [] } });
    expect(
      screen.getByRole('region', { name: 'No text channels yet' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Invite people' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Create a channel' }),
    ).toBeNull();
  });
});
