import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MentionSeenTracker,
  SEEN_DWELL_MS,
  SEEN_FLUSH_MS,
} from './mention-seen-tracker';

describe('MentionSeenTracker', () => {
  let attentive: boolean;
  let onFlush: ReturnType<typeof vi.fn<(ids: string[]) => void>>;
  let tracker: MentionSeenTracker;

  beforeEach(() => {
    vi.useFakeTimers();
    attentive = true;
    onFlush = vi.fn<(ids: string[]) => void>();
    tracker = new MentionSeenTracker({
      onFlush,
      isAttentive: () => attentive,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports a message that stays in view for the dwell', () => {
    tracker.enter('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS + SEEN_FLUSH_MS);
    expect(onFlush).toHaveBeenCalledWith(['m-1']);
  });

  it('ignores a message scrolled past quickly', () => {
    tracker.enter('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS / 2);
    tracker.leave('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS * 4);
    expect(onFlush).not.toHaveBeenCalled();
  });

  it('starts the dwell again after the message comes back', () => {
    tracker.enter('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS - 100);
    tracker.leave('m-1');
    tracker.enter('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS - 100);
    expect(onFlush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100 + SEEN_FLUSH_MS);
    expect(onFlush).toHaveBeenCalledWith(['m-1']);
  });

  it('does not count time while the tab is hidden or unfocused', () => {
    attentive = false;
    tracker.enter('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS * 4);
    expect(onFlush).not.toHaveBeenCalled();

    attentive = true;
    tracker.attentionChanged();
    vi.advanceTimersByTime(SEEN_DWELL_MS + SEEN_FLUSH_MS);
    expect(onFlush).toHaveBeenCalledWith(['m-1']);
  });

  it('stops a running dwell when attention is lost', () => {
    tracker.enter('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS - 100);
    attentive = false;
    tracker.attentionChanged();
    vi.advanceTimersByTime(SEEN_DWELL_MS * 4);
    expect(onFlush).not.toHaveBeenCalled();
  });

  it('batches messages read close together and reports each once', () => {
    tracker.enter('m-1');
    vi.advanceTimersByTime(200);
    tracker.enter('m-2');
    vi.advanceTimersByTime(SEEN_DWELL_MS + SEEN_FLUSH_MS);
    expect(onFlush).toHaveBeenCalledTimes(1);
    expect(onFlush).toHaveBeenCalledWith(['m-1', 'm-2']);

    tracker.leave('m-1');
    tracker.enter('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS * 4);
    expect(onFlush).toHaveBeenCalledTimes(1);
  });

  it('sends what is waiting when disposed', () => {
    tracker.enter('m-1');
    vi.advanceTimersByTime(SEEN_DWELL_MS);
    tracker.dispose();
    expect(onFlush).toHaveBeenCalledWith(['m-1']);
    tracker.enter('m-2');
    tracker.dispose();
    expect(onFlush).toHaveBeenCalledTimes(1);
  });

  describe('without a dwell (read markers)', () => {
    let immediate: MentionSeenTracker;

    beforeEach(() => {
      immediate = new MentionSeenTracker({
        onFlush,
        isAttentive: () => attentive,
        dwellMs: 0,
      });
    });

    it('counts a message the moment it is in view', () => {
      immediate.enter('m-1');
      immediate.leave('m-1');
      vi.advanceTimersByTime(SEEN_FLUSH_MS);
      expect(onFlush).toHaveBeenCalledWith(['m-1']);
    });

    it('waits for attention, then counts what is in view', () => {
      attentive = false;
      immediate.enter('m-1');
      immediate.enter('m-2');
      immediate.leave('m-2');
      vi.advanceTimersByTime(SEEN_FLUSH_MS);
      expect(onFlush).not.toHaveBeenCalled();

      attentive = true;
      immediate.attentionChanged();
      vi.advanceTimersByTime(SEEN_FLUSH_MS);
      expect(onFlush).toHaveBeenCalledWith(['m-1']);
    });

    it('sends a message seen just before leaving', () => {
      immediate.enter('m-1');
      immediate.dispose();
      expect(onFlush).toHaveBeenCalledWith(['m-1']);
    });
  });
});
