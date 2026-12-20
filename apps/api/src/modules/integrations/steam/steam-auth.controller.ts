import {
  Body,
  Controller,
  HttpCode,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { CsrfGuard, CsrfMode } from '../../auth/csrf.guard';
import { writeSteamIntentCookie } from './steam-intent-cookie';
import { SteamLinkService } from './steam-link.service';
import { SteamLoginRequestDto, SteamRedirectResponseDto } from './steam.dto';

@ApiTags('auth')
@Controller('auth/steam')
@UseGuards(CsrfGuard)
export class SteamAuthController {
  constructor(
    private readonly link: SteamLinkService,
    private readonly config: ConfigService,
  ) {}

  @Post('login')
  @HttpCode(200)
  @CsrfMode('origin')
  @UseGuards(ThrottlerGuard)
  @ApiOperation({
    summary: 'Start signing in with a linked Steam account',
    description:
      'Sets a short-lived cookie for the round trip and returns the Steam sign-in URL. Only Steam accounts already linked to a Guildcore account can sign in.',
  })
  @ApiOkResponse({ type: SteamRedirectResponseDto })
  @ApiForbiddenResponse({ description: 'Origin is not allowed' })
  async login(
    @Body() body: SteamLoginRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SteamRedirectResponseDto> {
    const started = await this.link.startLogin(body.inviteToken);
    writeSteamIntentCookie(
      response,
      this.config.getOrThrow<string>('apiUrl'),
      started.token,
    );
    return { redirectUrl: started.redirectUrl };
  }
}
