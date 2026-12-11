import { useEffect, useMemo, useRef } from 'react';
import { releaseMessagesSocket, retainMessagesSocket } from './messages-socket';
import { TYPING_START, TYPING_STOP } from './typing';
import { createTypingThrottle, type TypingThrottle } from './typing-throttle';

/**
 * Announces the current user's typing in a channel. Feed it every draft
 * change; it throttles to heartbeats and stops on idle, empty draft, channel
 * switch and unmount.
 */
export function useTypingEmitter(channelId: string): TypingThrottle {
  const throttle = useRef<TypingThrottle | null>(null);

  useEffect(() => {
    const socket = retainMessagesSocket();
    const current = createTypingThrottle({
      onStart: () => {
        socket.emit(TYPING_START, { channelId });
      },
      onStop: () => {
        socket.emit(TYPING_STOP, { channelId });
      },
    });
    throttle.current = current;
    return () => {
      current.stop();
      if (throttle.current === current) {
        throttle.current = null;
      }
      releaseMessagesSocket();
    };
  }, [channelId]);

  return useMemo(
    () => ({
      update: (draft: string) => throttle.current?.update(draft),
      stop: () => throttle.current?.stop(),
    }),
    [],
  );
}
