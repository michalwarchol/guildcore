import type { Socket } from 'socket.io-client';

const holders = new Map<string, number>();

/**
 * Several hooks follow the open guild's room (events, unread channels). Each
 * joins it with `guild.subscribe`, which the server allows twice, but leaving
 * is shared: call retainGuildRoom when a hook starts following the guild and
 * releaseGuildRoom when it stops, and only the last one out leaves the room.
 */
export function retainGuildRoom(guildId: string): void {
  holders.set(guildId, (holders.get(guildId) ?? 0) + 1);
}

export function releaseGuildRoom(
  socket: Pick<Socket, 'emit'>,
  guildId: string,
): void {
  const remaining = (holders.get(guildId) ?? 1) - 1;
  if (remaining > 0) {
    holders.set(guildId, remaining);
    return;
  }
  holders.delete(guildId);
  socket.emit('guild.unsubscribe', { guildId });
}
