import { afterEach, describe, expect, it, vi } from 'vitest';
import { releaseMessagesSocket, retainMessagesSocket } from './messages-socket';

const socket = vi.hoisted(() => ({
  active: false,
  connect: vi.fn(() => {
    socket.active = true;
  }),
  disconnect: vi.fn(() => {
    socket.active = false;
  }),
}));

vi.mock('socket.io-client', () => ({ io: () => socket }));

describe('messages socket', () => {
  afterEach(() => vi.clearAllMocks());

  it('connects once for everyone, also while still connecting', () => {
    retainMessagesSocket();
    retainMessagesSocket();

    expect(socket.connect).toHaveBeenCalledTimes(1);

    releaseMessagesSocket();
    expect(socket.disconnect).not.toHaveBeenCalled();
    releaseMessagesSocket();
    expect(socket.disconnect).toHaveBeenCalledTimes(1);
  });

  it('connects again after everyone let go', () => {
    retainMessagesSocket();
    releaseMessagesSocket();
    retainMessagesSocket();

    expect(socket.connect).toHaveBeenCalledTimes(2);
    releaseMessagesSocket();
  });
});
