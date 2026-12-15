import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { GuildsModule } from '../guilds/guilds.module';
import { MentionBroadcaster } from './mention-broadcaster';
import { MessageMention } from './message-mention.entity';
import { MentionsController } from './mentions.controller';
import { MentionsGateway } from './mentions.gateway';
import { MentionsRepository } from './mentions.repository';
import { MentionsService } from './mentions.service';

/** Member mentions in messages and their unread counts. */
@Module({
  imports: [
    AuthModule,
    GuildsModule,
    TypeOrmModule.forFeature([MessageMention]),
  ],
  controllers: [MentionsController],
  providers: [
    MentionsService,
    MentionsRepository,
    MentionBroadcaster,
    MentionsGateway,
  ],
  exports: [MentionsService],
})
export class MentionsModule {}
