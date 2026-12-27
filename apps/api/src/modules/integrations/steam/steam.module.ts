import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../../auth/auth.module';
import { GuildsModule } from '../../guilds/guilds.module';
import { SteamApiClient } from './steam-api.client';
import { SteamAuthController } from './steam-auth.controller';
import { SteamAuthIntent } from './steam-auth-intent.entity';
import { SteamDataService } from './steam-data.service';
import { SteamDesktopAttemptsService } from './steam-desktop-attempts.service';
import { SteamDesktopController } from './steam-desktop.controller';
import { SteamDesktopService } from './steam-desktop.service';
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
  controllers: [SteamController, SteamAuthController, SteamDesktopController],
  providers: [
    SteamOpenIdClient,
    SteamApiClient,
    SteamIntentsService,
    SteamLinkService,
    SteamDataService,
    SteamDesktopAttemptsService,
    SteamDesktopService,
  ],
})
export class SteamModule {}
