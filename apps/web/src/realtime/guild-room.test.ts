import { describe, expect, it, vi } from 'vitest';
import { releaseGuildRoom, retainGuildRoom } from './guild-room';

describe('guild room sharing', () => {
  it('leaves the room only when the last follower lets go', () => {
    const socket = { emit: vi.fn() };
    retainGuildRoom('guild-1');
    retainGuildRoom('guild-1');

    releaseGuildRoom(socket, 'guild-1');
    expect(socket.emit).not.toHaveBeenCalled();

    releaseGuildRoom(socket, 'guild-1');
    expect(socket.emit).toHaveBeenCalledWith('guild.unsubscribe', {
      guildId: 'guild-1',
    });
  });

  it('counts each guild on its own', () => {
    const socket = { emit: vi.fn() };
    retainGuildRoom('guild-1');
    retainGuildRoom('guild-2');

    releaseGuildRoom(socket, 'guild-2');
    expect(socket.emit).toHaveBeenCalledWith('guild.unsubscribe', {
      guildId: 'guild-2',
    });
    releaseGuildRoom(socket, 'guild-1');
    expect(socket.emit).toHaveBeenCalledTimes(2);
  });
});
