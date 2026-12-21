import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { GameTagsModule } from '../game-tags/game-tags.module';
import { GuildsModule } from '../guilds/guilds.module';
import { ChannelAccessService } from './channel-access.service';
import { ChannelSection } from './channel-section.entity';
import { Channel } from './channel.entity';
import { ChannelsController, SectionsController } from './channels.controller';
import { ChannelsService } from './channels.service';

@Module({
  imports: [
    AuthModule,
    GuildsModule,
    GameTagsModule,
    TypeOrmModule.forFeature([Channel, ChannelSection]),
  ],
  controllers: [ChannelsController, SectionsController],
  providers: [ChannelsService, ChannelAccessService],
  exports: [ChannelAccessService, ChannelsService],
})
export class ChannelsModule {}
