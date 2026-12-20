import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../../auth/auth.module';
import { GuildsModule } from '../../guilds/guilds.module';
import { SteamApiClient } from './steam-api.client';
import { SteamAuthController } from './steam-auth.controller';
import { SteamAuthIntent } from './steam-auth-intent.entity';
import { SteamDataService } from './steam-data.service';
import { SteamIntentsService } from './steam-intents.service';
import { SteamLinkService } from './steam-link.service';
import { SteamOpenIdClient } from './steam-openid.client';
import { SteamOwnedGame } from './steam-owned-game.entity';
import { SteamProfile } from './steam-profile.entity';
import { SteamController } from './steam.controller';

/** Steam account linking, Steam sign-in, and cached Steam Web API data. */
@Module({
  imports: [
    AuthModule,
    GuildsModule,
    TypeOrmModule.forFeature([SteamProfile, SteamOwnedGame, SteamAuthIntent]),
  ],
  controllers: [SteamController, SteamAuthController],
  providers: [
    SteamOpenIdClient,
    SteamApiClient,
    SteamIntentsService,
    SteamLinkService,
    SteamDataService,
  ],
})
export class SteamModule {}
