import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ChannelsModule } from '../channels/channels.module';
import { GuildsModule } from '../guilds/guilds.module';
import { ReadMarker } from './read-marker.entity';
import { ReadStateBroadcaster } from './read-state-broadcaster';
import { ReadStateController } from './read-state.controller';
import { ReadStateGateway } from './read-state.gateway';
import { ReadStateRepository } from './read-state.repository';
import { ReadStateService } from './read-state.service';

/**
 * Read markers per user and text channel, the unread state of a guild's
 * channels, and `channel.activity` fan-out to `guild:{id}` (the room events
 * use; clients join it with `guild.subscribe`). Messages calls in here when a
 * message is created; this module never imports Messages.
 */
@Module({
  imports: [
    AuthModule,
    ChannelsModule,
    GuildsModule,
    TypeOrmModule.forFeature([ReadMarker]),
  ],
  controllers: [ReadStateController],
  providers: [
    ReadStateService,
    ReadStateRepository,
    ReadStateBroadcaster,
    ReadStateGateway,
  ],
  exports: [ReadStateService],
})
export class ReadStateModule {}
