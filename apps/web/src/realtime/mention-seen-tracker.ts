/** How long a message must stay on screen before it counts as read. */
export const SEEN_DWELL_MS = 800;
/** Seen ids are sent together, this long after the first of a batch. */
export const SEEN_FLUSH_MS = 500;

export type MentionSeenTrackerOptions = {
  onFlush: (messageIds: string[]) => void;
  /** Whether the reader is looking: the tab is visible and focused. */
  isAttentive: () => boolean;
  /** Zero or less: a message counts as read the moment it is in view. */
  dwellMs?: number;
  flushMs?: number;
};

/**
 * Decides when a message that mentions the reader has really been read: it
 * must stay in view, uninterrupted, for a short dwell while the page is
 * visible and focused. Scrolling past, a background tab or another window in
 * front do not count. Each id is reported once. With no dwell, a message in
 * view while the reader is attentive counts at once.
 */
export class MentionSeenTracker {
  private readonly inView = new Set<string>();
  private readonly dwell = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly reported = new Set<string>();
  private pending: string[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly dwellMs: number;
  private readonly flushMs: number;

  constructor(private readonly options: MentionSeenTrackerOptions) {
    this.dwellMs = options.dwellMs ?? SEEN_DWELL_MS;
    this.flushMs = options.flushMs ?? SEEN_FLUSH_MS;
  }

  /** The message is now far enough into view to be read. */
  enter(messageId: string): void {
    if (this.reported.has(messageId)) {
      return;
    }
    this.inView.add(messageId);
    if (this.options.isAttentive()) {
      this.startDwell(messageId);
    }
  }

  /** The message left view, or stopped being tracked. */
  leave(messageId: string): void {
    this.inView.delete(messageId);
    this.stopDwell(messageId);
  }

  /** Call when visibility or focus changes. */
  attentionChanged(): void {
    if (!this.options.isAttentive()) {
      for (const id of this.dwell.keys()) {
        this.stopDwell(id);
      }
      return;
    }
    // Without a dwell, startDwell reports and removes the id at once; a Set
    // allows deleting the current entry while it is being iterated.
    for (const id of this.inView) {
      this.startDwell(id);
    }
  }

  /** Sends what is waiting now and stops every timer. */
  dispose(): void {
    for (const id of this.dwell.keys()) {
      this.stopDwell(id);
    }
    this.inView.clear();
    this.flush();
  }

  private startDwell(messageId: string): void {
    if (this.dwellMs <= 0) {
      this.report(messageId);
      return;
    }
    if (this.dwell.has(messageId)) {
      return;
    }
    this.dwell.set(
      messageId,
      setTimeout(() => {
        this.dwell.delete(messageId);
        if (!this.inView.has(messageId) || !this.options.isAttentive()) {
          return;
        }
        this.report(messageId);
      }, this.dwellMs),
    );
  }

  /** Queues a message as read; dispose() sends what is queued. */
  private report(messageId: string): void {
    this.inView.delete(messageId);
    this.reported.add(messageId);
    this.pending.push(messageId);
    this.flushTimer ??= setTimeout(() => this.flush(), this.flushMs);
  }

  private stopDwell(messageId: string): void {
    const timer = this.dwell.get(messageId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.dwell.delete(messageId);
    }
  }

  private flush(): void {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.pending.length === 0) {
      return;
    }
    const ids = this.pending;
    this.pending = [];
    this.options.onFlush(ids);
  }
}
