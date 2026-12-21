import { Module } from '@nestjs/common';
import { PresenceService } from './presence.service';

/**
 * Tracks who is connected, in Redis. A leaf: it knows sockets and users, not
 * guilds. GuildsModule turns changes into `user.presence_changed` events.
 */
@Module({
  providers: [PresenceService],
  exports: [PresenceService],
})
export class PresenceModule {}
