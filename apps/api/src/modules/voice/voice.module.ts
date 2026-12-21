import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ChannelsModule } from '../channels/channels.module';
import { GuildsModule } from '../guilds/guilds.module';
import { VoiceBroadcaster } from './voice-broadcaster';
import { VoiceMediaClient } from './voice-media.client';
import { VoiceStateStore } from './voice-state.store';
import { VoiceWebhookController } from './voice-webhook.controller';
import { VoiceController } from './voice.controller';
import { VoiceGateway } from './voice.gateway';
import { VoiceService } from './voice.service';

/**
 * Admission to voice channels and who is in them. Audio goes straight between
 * clients and LiveKit. Voice listens to auth, guilds and channels for lost
 * access; none of them import it.
 */
@Module({
  imports: [AuthModule, ChannelsModule, GuildsModule],
  controllers: [VoiceController, VoiceWebhookController],
  providers: [
    VoiceService,
    VoiceMediaClient,
    VoiceStateStore,
    VoiceBroadcaster,
    VoiceGateway,
  ],
})
export class VoiceModule {}
