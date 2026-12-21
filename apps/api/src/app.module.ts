import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StorageModule } from '@nestjs/storage';
import { TypeOrmModule } from '@nestjs/typeorm';
import { validateEnv } from './config/validate-env';
import { HealthController } from './health/health.controller';
import { AccountModule } from './modules/account/account.module';
import { AuthModule } from './modules/auth/auth.module';
import { ChannelsModule } from './modules/channels/channels.module';
import { EventsModule } from './modules/events/events.module';
import { GameTagsModule } from './modules/game-tags/game-tags.module';
import { GuildsModule } from './modules/guilds/guilds.module';
import { SteamModule } from './modules/integrations/steam/steam.module';
import { MentionsModule } from './modules/mentions/mentions.module';
import { MessagesModule } from './modules/messages/messages.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ReadStateModule } from './modules/read-state/read-state.module';
import { UsersModule } from './modules/users/users.module';
import { VoiceModule } from './modules/voice/voice.module';
import { RedisModule } from './redis/redis.module';
import { ImagesModule } from './storage/images.module';
import { createStorageOptions } from './storage/storage.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnv,
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.getOrThrow<string>('databaseUrl'),
        autoLoadEntities: true,
        synchronize: false,
        migrationsRun: false,
      }),
    }),
    StorageModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createStorageOptions,
    }),
    RedisModule,
    ImagesModule,
    AuthModule,
    AccountModule,
    UsersModule,
    NotificationsModule,
    GuildsModule,
    GameTagsModule,
    ChannelsModule,
    MentionsModule,
    ReadStateModule,
    MessagesModule,
    EventsModule,
    VoiceModule,
    SteamModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
