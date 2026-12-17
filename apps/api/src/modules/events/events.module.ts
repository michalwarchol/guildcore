import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { ChannelsModule } from '../channels/channels.module';
import { GuildsModule } from '../guilds/guilds.module';
import { MessagesModule } from '../messages/messages.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { EventBroadcaster } from './event-broadcaster';
import { EventParticipant } from './event-participant.entity';
import { GuildEvent } from './event.entity';
import { EventsController } from './events.controller';
import { EventsGateway } from './events.gateway';
import { EventsRepository } from './events.repository';
import { EventsService } from './events.service';

@Module({
  imports: [
    AuthModule,
    ChannelsModule,
    GuildsModule,
    MessagesModule,
    NotificationsModule,
    UsersModule,
    TypeOrmModule.forFeature([GuildEvent, EventParticipant]),
  ],
  controllers: [EventsController],
  providers: [EventsService, EventsRepository, EventsGateway, EventBroadcaster],
})
export class EventsModule {}
