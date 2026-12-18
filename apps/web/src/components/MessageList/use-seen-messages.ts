import { useEffect, useRef, type RefObject } from 'react';
import { MentionSeenTracker } from '../../realtime/mention-seen-tracker';

/** Share of a row that must be in view, or share of the view it must fill. */
const ROW_SHARE = 0.6;
const VIEW_SHARE = 0.5;

/** The tab is visible and the window has focus: the rule for mentions. */
export function isFocusedPage(): boolean {
  return document.visibilityState === 'visible' && document.hasFocus();
}

/** The tab is visible, even behind another window: the rule for read markers. */
export function isPageVisible(): boolean {
  return document.visibilityState === 'visible';
}

export type SeenOptions = {
  /** How long a row must stay in view; zero counts it at once. */
  dwellMs?: number;
  isAttentive?: () => boolean;
};

/**
 * Watches the rows of `ids` inside the scroller and calls `onSeen` with the
 * ones the reader has really looked at (see MentionSeenTracker). By default
 * a row must stay in view for a short dwell while the page is focused.
 */
export function useSeenMessages(
  scrollerRef: RefObject<HTMLElement | null>,
  stackRef: RefObject<HTMLElement | null>,
  ids: ReadonlySet<string> | undefined,
  onSeen: ((messageIds: string[]) => void) | undefined,
  rowsKey: unknown,
  options: SeenOptions = {},
): void {
  const onSeenRef = useRef(onSeen);
  onSeenRef.current = onSeen;
  const trackerRef = useRef<MentionSeenTracker | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const observed = useRef(new Map<string, Element>());
  const enabled = onSeen !== undefined;
  const dwellMs = options.dwellMs;
  const isAttentive = options.isAttentive ?? isFocusedPage;

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!enabled || !scroller || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const tracker = new MentionSeenTracker({
      onFlush: (messageIds) => onSeenRef.current?.(messageIds),
      isAttentive,
      dwellMs,
    });
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.messageId;
          if (!id) {
            continue;
          }
          const view = entry.rootBounds?.height ?? 0;
          const readable =
            entry.isIntersecting &&
            (entry.intersectionRatio >= ROW_SHARE ||
              (view > 0 && entry.intersectionRect.height >= view * VIEW_SHARE));
          if (readable) {
            tracker.enter(id);
          } else {
            tracker.leave(id);
          }
        }
      },
      { root: scroller, threshold: [0, 0.25, ROW_SHARE, 1] },
    );
    const onAttention = (): void => tracker.attentionChanged();
    document.addEventListener('visibilitychange', onAttention);
    window.addEventListener('focus', onAttention);
    window.addEventListener('blur', onAttention);
    trackerRef.current = tracker;
    observerRef.current = observer;
    const rows = observed.current;
    return () => {
      document.removeEventListener('visibilitychange', onAttention);
      window.removeEventListener('focus', onAttention);
      window.removeEventListener('blur', onAttention);
      observer.disconnect();
      tracker.dispose();
      rows.clear();
      trackerRef.current = null;
      observerRef.current = null;
    };
  }, [enabled, scrollerRef, dwellMs, isAttentive]);

  // Rows come and go as history loads: observe exactly the tracked ones.
  useEffect(() => {
    const observer = observerRef.current;
    const tracker = trackerRef.current;
    const stack = stackRef.current;
    if (!observer || !tracker || !stack) {
      return;
    }
    const wanted = new Map<string, Element>();
    for (const element of stack.querySelectorAll<HTMLElement>(
      '[data-message-id]',
    )) {
      const id = element.dataset.messageId;
      if (id && ids?.has(id)) {
        wanted.set(id, element);
      }
    }
    for (const [id, element] of observed.current) {
      if (wanted.get(id) !== element) {
        observer.unobserve(element);
        tracker.leave(id);
        observed.current.delete(id);
      }
    }
    for (const [id, element] of wanted) {
      if (!observed.current.has(id)) {
        observer.observe(element);
        observed.current.set(id, element);
      }
    }
  }, [ids, rowsKey, stackRef, enabled]);
}
