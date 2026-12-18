import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  chronologicalMessages,
  messageWindowsQueryKey,
  useMessages,
  useMessageWindow,
  type Message,
} from '../../api/messages';
import { isAfter } from '../../api/read-state';
import type {
  FocusRequest,
  MessageListProps,
} from '../MessageList/MessageList';
import type { OpenedSnapshot } from './use-read-tracking';

/** A request from outside the chat to bring a message into view. */
export type JumpRequest = {
  messageId: string;
  /** A new key asks again, even for the same message. */
  key: number;
};

type NavigationListProps = Pick<
  MessageListProps,
  | 'messages'
  | 'hasOlder'
  | 'loadingOlder'
  | 'onLoadOlder'
  | 'hasNewer'
  | 'loadingNewer'
  | 'onLoadNewer'
  | 'detached'
  | 'onJumpToLatest'
  | 'focusRequest'
>;

export type MessageNavigation = {
  /** The messages shown: the live history, or a window around a jump. */
  messages: Message[];
  hasOlder: boolean;
  /** Reading a window of older history instead of the live end. */
  detached: boolean;
  /** Changes whenever the list switches between live and a window. */
  mode: string;
  loading: boolean;
  /** The live history could not be loaded. */
  failed: boolean;
  /** The shown history is ready to list. */
  ready: boolean;
  listProps: NavigationListProps;
  jumpTo: (messageId: string) => void;
  jumpToLatest: () => void;
};

type Options = {
  channelId: string;
  /** Jumps to this message once the channel's history has loaded. */
  jumpRequest: JumpRequest | null;
  /** Where the reader had read up to when the channel opened. */
  opened: OpenedSnapshot | null;
  /** A jump pointed at a message that no longer exists. */
  onUnavailable: () => void;
};

/**
 * Which part of a channel's history is shown: the live end, or a window of
 * older history opened around a message the reader jumped to.
 */
export function useMessageNavigation({
  channelId,
  jumpRequest,
  opened,
  onUnavailable,
}: Options): MessageNavigation {
  const queryClient = useQueryClient();
  const messagesQuery = useMessages(channelId);
  // Set while reading a window of older history opened by a jump.
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const windowQuery = useMessageWindow(channelId, anchorId);
  const focusKey = useRef(0);
  const liveMessages = chronologicalMessages(messagesQuery.data?.pages ?? []);
  const windowMessages = chronologicalMessages(windowQuery.data?.pages ?? []);
  const detached = anchorId !== null;
  const messages = detached ? windowMessages : liveMessages;
  const hasOlder = detached
    ? windowQuery.hasNextPage
    : messagesQuery.hasNextPage;

  function focus(messageId: string, highlight = true): void {
    focusKey.current += 1;
    const request = { messageId, key: focusKey.current };
    setFocusRequest(highlight ? request : { ...request, highlight: false });
  }

  /**
   * Brings a message into view. One already loaded is scrolled to; any other
   * opens a window of history around it instead of loading every page between.
   */
  function jumpTo(messageId: string): void {
    focus(messageId);
    if (messages.some((loaded) => loaded.id === messageId)) {
      return;
    }
    const inLive = liveMessages.some((loaded) => loaded.id === messageId);
    setAnchorId(inLive ? null : messageId);
  }

  function jumpToLatest(): void {
    setAnchorId(null);
    setFocusRequest(null);
  }

  // Waiting for the live history means a recent message is scrolled to
  // instead of opening a window around it.
  const liveLoaded = messagesQuery.isSuccess;
  const handledJumpKey = useRef<number | null>(null);
  const jumpFromOutside = useEffectEvent((messageId: string) => {
    jumpTo(messageId);
  });
  useEffect(() => {
    if (
      !jumpRequest ||
      !liveLoaded ||
      handledJumpKey.current === jumpRequest.key
    ) {
      return;
    }
    handledJumpKey.current = jumpRequest.key;
    jumpFromOutside(jumpRequest.messageId);
  }, [jumpRequest, liveLoaded]);

  // More unread messages than the first page holds: open the history at the
  // last message read instead, so the divider is on screen. A jump asked for
  // from outside (a mention, a notification) wins.
  const handledOpenJump = useRef(false);
  const jumpToLastRead = useEffectEvent(() => {
    const since = opened?.since;
    const oldest = liveMessages[0];
    if (
      jumpRequest ||
      !since?.id ||
      !oldest ||
      !messagesQuery.hasNextPage ||
      !isAfter(oldest, since)
    ) {
      return;
    }
    focus(since.id, false);
    setAnchorId(since.id);
  });
  const openedKnown = opened !== null;
  useEffect(() => {
    if (!liveLoaded || !openedKnown || handledOpenJump.current) {
      return;
    }
    handledOpenJump.current = true;
    jumpToLastRead();
  }, [liveLoaded, openedKnown]);

  const windowFailed = windowQuery.isError;
  const reportUnavailable = useEffectEvent(onUnavailable);
  useEffect(() => {
    if (!windowFailed) {
      return;
    }
    // Typically removed after it was listed; stay on the live history, and
    // forget the failure so a later jump asks again.
    queryClient.removeQueries({ queryKey: messageWindowsQueryKey(channelId) });
    setAnchorId(null);
    setFocusRequest(null);
    reportUnavailable();
  }, [windowFailed, queryClient, channelId]);

  return {
    messages,
    hasOlder,
    detached,
    mode: anchorId ?? 'live',
    loading: messagesQuery.isPending || (detached && windowQuery.isPending),
    failed: messagesQuery.isError,
    ready: detached ? windowQuery.isSuccess : messagesQuery.isSuccess,
    listProps: {
      messages,
      hasOlder,
      loadingOlder: detached
        ? windowQuery.isFetchingNextPage
        : messagesQuery.isFetchingNextPage,
      onLoadOlder: () => {
        void (detached
          ? windowQuery.fetchNextPage()
          : messagesQuery.fetchNextPage());
      },
      hasNewer: detached && windowQuery.hasPreviousPage,
      loadingNewer: detached && windowQuery.isFetchingPreviousPage,
      onLoadNewer: () => {
        void windowQuery.fetchPreviousPage();
      },
      detached,
      onJumpToLatest: jumpToLatest,
      focusRequest,
    },
    jumpTo,
    jumpToLatest,
  };
}
