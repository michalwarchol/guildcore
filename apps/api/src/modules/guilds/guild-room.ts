/**
 * Members' sockets join this room for the guild they have open with
 * `guild.subscribe` (EventsGateway), after a membership check, and are taken
 * out when removed from the guild. It carries event changes,
 * `channel.activity`, `user.presence_changed` and
 * `voice.participants_changed`. Every member can view every channel, so anything
 * sent here is safe for all of them; per-channel permissions would change that.
 */
export function guildRoom(guildId: string): string {
  return `guild:${guildId}`;
}
