import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { clientInfo, clientIp } from '../../auth/client-info';
import { CsrfGuard, CsrfMode } from '../../auth/csrf.guard';
import { CurrentUser } from '../../auth/current-user.decorator';
import { SessionAuthGuard } from '../../auth/session-auth.guard';
import { writeSession } from '../../auth/session-transport';
import { User } from '../../users/user.entity';
import { SteamDesktopService } from './steam-desktop.service';
import {
  SteamDesktopCompleteRequestDto,
  SteamDesktopLinkResponseDto,
  SteamDesktopLoginResponseDto,
  SteamDesktopStartRequestDto,
  SteamRedirectResponseDto,
} from './steam.dto';
import type { OpenIdQuery } from './steam-openid.client';

/** Steam sign-in and linking for the desktop app, through the system browser. */
@ApiTags('integrations')
@Controller()
export class SteamDesktopController {
  constructor(
    private readonly steam: SteamDesktopService,
    private readonly config: ConfigService,
  ) {}

  @Post('auth/steam/desktop/start')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('origin')
  @ApiOperation({ summary: 'Start signing in with Steam from the desktop app' })
  @ApiOkResponse({ type: SteamRedirectResponseDto })
  @ApiForbiddenResponse({ description: 'Origin is not allowed' })
  async startLogin(
    @Body() body: SteamDesktopStartRequestDto,
  ): Promise<SteamRedirectResponseDto> {
    return { redirectUrl: await this.steam.start(null, body) };
  }

  @Post('auth/steam/desktop/complete')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('origin')
  @ApiOperation({ summary: 'Trade the code from Steam sign-in for a session' })
  @ApiOkResponse({ type: SteamDesktopLoginResponseDto })
  @ApiForbiddenResponse({ description: 'Origin is not allowed' })
  async completeLogin(
    @Body() body: SteamDesktopCompleteRequestDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SteamDesktopLoginResponseDto> {
    const result = await this.steam.completeLogin(body, clientInfo(request));
    if (result.outcome === 'signed_in') {
      writeSession(
        request,
        response,
        this.config.getOrThrow<string>('apiUrl'),
        result.signedIn.session.token,
      );
    }
    return { outcome: result.outcome };
  }

  @Post('integrations/steam/desktop/start')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard, ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start linking Steam from the desktop app' })
  @ApiOkResponse({ type: SteamRedirectResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin was rejected' })
  async startLink(
    @CurrentUser() user: User,
    @Body() body: SteamDesktopStartRequestDto,
  ): Promise<SteamRedirectResponseDto> {
    return { redirectUrl: await this.steam.start(user.id, body) };
  }

  @Post('integrations/steam/desktop/complete')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard, ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Link the Steam account the code stands for' })
  @ApiOkResponse({ type: SteamDesktopLinkResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin was rejected' })
  async completeLink(
    @CurrentUser() user: User,
    @Body() body: SteamDesktopCompleteRequestDto,
    @Req() request: Request,
  ): Promise<SteamDesktopLinkResponseDto> {
    return {
      outcome: await this.steam.completeLink(user.id, body, clientIp(request)),
    };
  }

  @Get('integrations/steam/desktop/callback')
  @UseGuards(ThrottlerGuard)
  @ApiOperation({
    summary: 'Steam OpenID return URL for the desktop app',
    description:
      'Verifies the Steam response and redirects to the app listening on this machine, with a one-time code or an outcome.',
  })
  @ApiFoundResponse({ description: 'Redirect to the desktop app' })
  @ApiBadRequestResponse({ description: 'Unknown or expired attempt' })
  async callback(
    @Query() query: OpenIdQuery,
    @Res() response: Response,
  ): Promise<void> {
    const appUrl = await this.steam.completeCallback(query);
    if (!appUrl) {
      response
        .status(400)
        .type('text/plain')
        .send(
          'This Steam sign-in has expired. Go back to Guildcore and try again.',
        );
      return;
    }
    response.redirect(302, appUrl);
  }
}
