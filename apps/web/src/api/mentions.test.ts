import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import {
  applyMentionCount,
  mentionsIn,
  unreadMentionsQueryKey,
  withChannelCount,
  type UnreadMentions,
} from './mentions';

const unread: UnreadMentions = {
  channels: [
    { channelId: 'general', count: 2, oldestMessageId: 'm-1' },
    { channelId: 'raids', count: 1, oldestMessageId: 'm-9' },
  ],
};

describe('withChannelCount', () => {
  it('replaces the count of one channel', () => {
    const next = withChannelCount(unread, {
      channelId: 'general',
      count: 1,
      oldestMessageId: 'm-2',
    });
    expect(mentionsIn(next, 'general')).toEqual({
      channelId: 'general',
      count: 1,
      oldestMessageId: 'm-2',
    });
    expect(mentionsIn(next, 'raids')?.count).toBe(1);
  });

  it('drops a channel once nothing is unread', () => {
    const next = withChannelCount(unread, {
      channelId: 'raids',
      count: 0,
      oldestMessageId: null,
    });
    expect(next?.channels.map((entry) => entry.channelId)).toEqual(['general']);
  });

  it('adds a channel that had no mentions', () => {
    const next = withChannelCount(
      { channels: [] },
      { channelId: 'new', count: 1, oldestMessageId: 'm-5' },
    );
    expect(next?.channels).toHaveLength(1);
  });

  it('leaves an unloaded guild unloaded', () => {
    expect(
      withChannelCount(undefined, {
        channelId: 'general',
        count: 3,
        oldestMessageId: 'm-1',
      }),
    ).toBeUndefined();
  });

  it('applying the same event twice changes nothing more', () => {
    const event = { channelId: 'general', count: 1, oldestMessageId: 'm-2' };
    const once = withChannelCount(unread, event);
    expect(withChannelCount(once, event)).toEqual(once);
  });
});

describe('applyMentionCount', () => {
  it('updates the guild the event belongs to', () => {
    const client = new QueryClient();
    client.setQueryData(unreadMentionsQueryKey('guild-1'), unread);
    client.setQueryData(unreadMentionsQueryKey('guild-2'), unread);

    applyMentionCount(client, {
      guildId: 'guild-1',
      channelId: 'general',
      count: 0,
      oldestMessageId: null,
    });

    expect(
      client.getQueryData<UnreadMentions>(unreadMentionsQueryKey('guild-1'))
        ?.channels,
    ).toHaveLength(1);
    expect(
      client.getQueryData<UnreadMentions>(unreadMentionsQueryKey('guild-2'))
        ?.channels,
    ).toHaveLength(2);
  });
});
