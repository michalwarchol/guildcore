import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '../../api/messages';
import { MessageList } from './MessageList';

function message(id: string, text: string, authorId = 'rowan'): Message {
  return {
    id,
    channelId: 'channel-1',
    author: {
      id: authorId,
      username: authorId,
      displayName: authorId === 'rowan' ? 'Rowan Ash' : 'Mina Cole',
      avatarUrl: null,
    },
    clientMessageId: null,
    kind: 'user',
    parts: [{ type: 'text', text }],
    createdAt: '2026-12-03T15:00:00.000Z',
    editedAt: null,
    deletedAt: null,
    pinnedAt: null,
    pinnedBy: null,
  };
}

function setBox(
  element: HTMLElement,
  height: { scrollHeight: number; clientHeight: number },
): void {
  Object.defineProperty(element, 'scrollHeight', {
    configurable: true,
    get: () => height.scrollHeight,
  });
  Object.defineProperty(element, 'clientHeight', {
    configurable: true,
    value: height.clientHeight,
  });
}

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  constructor(readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  trigger(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

describe('MessageList', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    FakeResizeObserver.instances = [];
  });

  it('shows one typing row per typer after the newest message', () => {
    render(
      <MessageList
        messages={[message('1', 'older'), message('2', 'newest')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
        typingUsers={[
          { id: 'mina', displayName: 'Mina Cole', avatarUrl: null },
          { id: 'ivo', displayName: 'Ivo Park', avatarUrl: null },
        ]}
      />,
    );

    const log = screen.getByRole('log', { name: 'Messages' });
    const newest = screen.getByText('newest');
    const mina = screen.getByText('Mina Cole is typing');
    const ivo = screen.getByText('Ivo Park is typing');
    expect(log).toContainElement(mina);
    expect(
      newest.compareDocumentPosition(mina) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      mina.compareDocumentPosition(ivo) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('re-pins to the bottom when someone starts typing', () => {
    const height = { scrollHeight: 1000, clientHeight: 200 };
    const props = {
      messages: [message('1', 'older')],
      hasOlder: false,
      loadingOlder: false,
      onLoadOlder: vi.fn(),
    };
    const { rerender } = render(<MessageList {...props} />);
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, height);

    height.scrollHeight = 1080;
    rerender(
      <MessageList
        {...props}
        typingUsers={[
          { id: 'mina', displayName: 'Mina Cole', avatarUrl: null },
        ]}
      />,
    );

    expect(log.scrollTop).toBe(1080);
  });

  it('opens scrolled to the newest message', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(
      1000,
    );
    render(
      <MessageList
        messages={[message('1', 'older'), message('2', 'newer')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );

    expect(screen.getByRole('log', { name: 'Messages' }).scrollTop).toBe(1000);
  });

  it('stays at the bottom when content grows after mount', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const height = { scrollHeight: 1000, clientHeight: 200 };
    render(
      <MessageList
        messages={[message('1', 'older')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, height);
    log.scrollTop = 800;
    fireEvent.scroll(log);

    height.scrollHeight = 1300;
    FakeResizeObserver.instances[0]?.trigger();

    expect(log.scrollTop).toBe(1300);
  });

  it('stays pinned when content grows before the scroll event is handled', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const height = { scrollHeight: 1000, clientHeight: 200 };
    render(
      <MessageList
        messages={[message('1', 'older')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, height);
    log.scrollTop = 800;
    fireEvent.scroll(log);

    height.scrollHeight = 1300;
    fireEvent.scroll(log);
    FakeResizeObserver.instances[0]?.trigger();

    expect(log.scrollTop).toBe(1300);
  });

  it('does not jump to the bottom on growth when the reader scrolled up', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const height = { scrollHeight: 1000, clientHeight: 200 };
    render(
      <MessageList
        messages={[message('1', 'older')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, height);
    log.scrollTop = 800;
    fireEvent.scroll(log);
    log.scrollTop = 300;
    fireEvent.scroll(log);

    height.scrollHeight = 1300;
    FakeResizeObserver.instances[0]?.trigger();

    expect(log.scrollTop).toBe(300);
  });

  it('renders messages oldest first so the newest is last', () => {
    render(
      <MessageList
        messages={[message('1', 'older'), message('2', 'newer', 'mina')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );

    const rows = screen.getAllByRole('article');
    expect(rows[0]).toHaveTextContent('older');
    expect(rows[1]).toHaveTextContent('newer');
    expect(rows[1]?.compareDocumentPosition(rows[0] as Node)).toBe(
      Node.DOCUMENT_POSITION_PRECEDING,
    );
  });

  it('loads older messages once when the scrolled list is near the top', () => {
    const onLoadOlder = vi.fn();
    render(
      <MessageList
        messages={[message('1', 'older'), message('2', 'newer')]}
        hasOlder
        loadingOlder={false}
        onLoadOlder={onLoadOlder}
      />,
    );
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, { scrollHeight: 1000, clientHeight: 200 });
    log.scrollTop = 0;

    fireEvent.scroll(log);
    fireEvent.scroll(log);

    expect(onLoadOlder).toHaveBeenCalledTimes(1);
  });

  it('does not load older messages when there is no further page', () => {
    const onLoadOlder = vi.fn();
    render(
      <MessageList
        messages={[message('1', 'only')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={onLoadOlder}
      />,
    );
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, { scrollHeight: 1000, clientHeight: 200 });
    log.scrollTop = 0;

    fireEvent.scroll(log);

    expect(onLoadOlder).not.toHaveBeenCalled();
  });

  it('stays put when a new message arrives away from the bottom', () => {
    const height = { scrollHeight: 1000, clientHeight: 200 };
    const { rerender } = render(
      <MessageList
        messages={[message('1', 'older')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, height);
    log.scrollTop = 800;
    fireEvent.scroll(log);
    log.scrollTop = 0;
    fireEvent.scroll(log);

    height.scrollHeight = 1200;
    rerender(
      <MessageList
        messages={[message('1', 'older'), message('2', 'newer')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );

    expect(log.scrollTop).toBe(0);
  });

  it('keeps the newest message in view when the reader is already at the bottom', () => {
    const height = { scrollHeight: 1000, clientHeight: 200 };
    const { rerender } = render(
      <MessageList
        messages={[message('1', 'older')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, height);
    log.scrollTop = 800;
    fireEvent.scroll(log);

    height.scrollHeight = 1200;
    rerender(
      <MessageList
        messages={[message('1', 'older'), message('2', 'newer')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
      />,
    );

    expect(log.scrollTop).toBe(1200);
  });

  it('preserves the reading position when older messages are prepended', () => {
    const height = { scrollHeight: 500, clientHeight: 200 };
    const onLoadOlder = vi.fn();
    const { rerender } = render(
      <MessageList
        messages={[message('2', 'newer')]}
        hasOlder
        loadingOlder={false}
        onLoadOlder={onLoadOlder}
      />,
    );
    const log = screen.getByRole('log', { name: 'Messages' });
    setBox(log, height);
    log.scrollTop = 10;
    fireEvent.scroll(log);

    height.scrollHeight = 900;
    rerender(
      <MessageList
        messages={[message('1', 'older'), message('2', 'newer')]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={onLoadOlder}
      />,
    );

    expect(log.scrollTop).toBe(410);
  });

  it('shows edit and remove only for the current user’s messages', () => {
    const actions = {
      currentUserId: 'rowan',
      onEdit: vi.fn(),
      onCopy: vi.fn(),
      onRemove: vi.fn(),
    };
    render(
      <MessageList
        messages={[
          message('1', 'mine', 'rowan'),
          message('2', 'theirs', 'mina'),
        ]}
        hasOlder={false}
        loadingOlder={false}
        onLoadOlder={vi.fn()}
        actions={actions}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Actions for message from Rowan Ash',
      }),
    );
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: 'Remove' }),
    ).toBeInTheDocument();

    const theirs = screen.getByRole('button', {
      name: 'Actions for message from Mina Cole',
    });
    fireEvent.pointerDown(theirs);
    fireEvent.click(theirs);
    expect(
      screen.getByRole('menuitem', { name: 'Copy text' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Edit' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Remove' }),
    ).not.toBeInTheDocument();
  });
});
