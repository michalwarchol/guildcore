import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ChannelsModule } from '../channels/channels.module';
import { GuildsModule } from '../guilds/guilds.module';
import { MentionsModule } from '../mentions/mentions.module';
import { ReadStateModule } from '../read-state/read-state.module';
import { UsersModule } from '../users/users.module';
import { MessageBroadcaster } from './message-broadcaster';
import { Message } from './message.entity';
import { MessagesController } from './messages.controller';
import { MessagesGateway } from './messages.gateway';
import { MessagesRepository } from './messages.repository';
import { MessagesService } from './messages.service';

@Module({
  imports: [
    AuthModule,
    ChannelsModule,
    GuildsModule,
    MentionsModule,
    ReadStateModule,
    UsersModule,
    TypeOrmModule.forFeature([Message]),
  ],
  controllers: [MessagesController],
  providers: [
    MessagesService,
    MessagesRepository,
    MessagesGateway,
    MessageBroadcaster,
  ],
  exports: [MessagesService],
})
export class MessagesModule {}
