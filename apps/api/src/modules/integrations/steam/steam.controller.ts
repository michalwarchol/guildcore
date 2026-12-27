import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiFoundResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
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
import {
  type AuthenticatedRequest,
  SessionAuthGuard,
} from '../../auth/session-auth.guard';
import { writeAuthCookies } from '../../auth/session-transport';
import { SESSION_COOKIE } from '../../auth/session-token';
import { User } from '../../users/user.entity';
import { SteamDataService } from './steam-data.service';
import { SteamLinkService } from './steam-link.service';
import type { OpenIdQuery } from './steam-openid.client';
import {
  clearSteamIntentCookie,
  readSteamIntentCookie,
  writeSteamIntentCookie,
} from './steam-intent-cookie';
import {
  GuildSteamActivityResponseDto,
  MemberSteamProfileResponseDto,
  SteamIntegrationResponseDto,
  SteamRedirectResponseDto,
  UnlinkSteamRequestDto,
  UpdateSteamSettingsRequestDto,
} from './steam.dto';

@ApiTags('integrations')
@Controller()
export class SteamController {
  constructor(
    private readonly link: SteamLinkService,
    private readonly data: SteamDataService,
    private readonly config: ConfigService,
  ) {}

  @Post('integrations/steam/link')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard, ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiCookieAuth('guildcore.session')
  @ApiOperation({
    summary: 'Start linking a Steam account to the signed-in user',
    description:
      'Sets a short-lived cookie for the round trip and returns the Steam sign-in URL to send the browser to.',
  })
  @ApiOkResponse({ type: SteamRedirectResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  async startLink(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SteamRedirectResponseDto> {
    const { currentUser, sessionId } = request;
    if (!currentUser || !sessionId) {
      throw new UnauthorizedException();
    }
    const started = await this.link.startLink(currentUser.id, sessionId);
    writeSteamIntentCookie(response, this.apiUrl(), started.token);
    return { redirectUrl: started.redirectUrl };
  }

  @Get('integrations/steam/callback')
  @UseGuards(ThrottlerGuard)
  @ApiOperation({
    summary: 'Steam OpenID return URL',
    description:
      'Verifies the Steam response with Steam and redirects to the web app with a `steam` outcome parameter. Linking requires the session that started it; signing in sets the session cookies.',
  })
  @ApiFoundResponse({ description: 'Redirect to the web app' })
  async callback(
    @Query() query: OpenIdQuery,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const intentToken = readSteamIntentCookie(request);
    clearSteamIntentCookie(response, this.apiUrl());
    const result = await this.link.completeCallback(
      intentToken,
      request.cookies?.[SESSION_COOKIE] as string | undefined,
      query,
      clientInfo(request),
    );
    if (result.signedIn) {
      writeAuthCookies(response, this.apiUrl(), result.signedIn.session.token);
    }
    response.redirect(302, result.redirectUrl);
  }

  @Get('integrations/steam')
  @UseGuards(SessionAuthGuard)
  @ApiCookieAuth('guildcore.session')
  @ApiOperation({ summary: "The signed-in user's Steam link" })
  @ApiOkResponse({ type: SteamIntegrationResponseDto })
  @ApiUnauthorizedResponse()
  getIntegration(
    @CurrentUser() user: User,
  ): Promise<SteamIntegrationResponseDto> {
    return this.data.integrationFor(user.id);
  }

  @Patch('integrations/steam')
  @UseGuards(SessionAuthGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiCookieAuth('guildcore.session')
  @ApiOperation({ summary: 'Change Steam link settings' })
  @ApiOkResponse({ type: SteamIntegrationResponseDto })
  @ApiNotFoundResponse({ description: 'Steam is not linked' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  async updateSettings(
    @CurrentUser() user: User,
    @Body() body: UpdateSteamSettingsRequestDto,
  ): Promise<SteamIntegrationResponseDto> {
    await this.link.updateSettings(user.id, body.showOnProfile);
    return this.data.integrationFor(user.id);
  }

  @Delete('integrations/steam')
  @HttpCode(204)
  @UseGuards(SessionAuthGuard, ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiCookieAuth('guildcore.session')
  @ApiOperation({
    summary: 'Unlink Steam, confirmed with the password',
    description: 'Removes the link and all cached Steam data.',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Current password is wrong' })
  @ApiNotFoundResponse({ description: 'Steam is not linked' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  unlink(
    @CurrentUser() user: User,
    @Body() body: UnlinkSteamRequestDto,
    @Req() request: Request,
  ): Promise<void> {
    return this.link.unlink(user.id, body.currentPassword, clientIp(request));
  }

  @Get('guilds/:guildId/steam-activity')
  @UseGuards(SessionAuthGuard)
  @ApiCookieAuth('guildcore.session')
  @ApiTags('guilds')
  @ApiOperation({
    summary: 'What guild members are playing on Steam',
    description:
      'Only members who linked Steam and show it on their profile are listed. Data may be up to a few minutes old.',
  })
  @ApiOkResponse({ type: GuildSteamActivityResponseDto })
  @ApiNotFoundResponse({ description: 'Guild not found' })
  @ApiUnauthorizedResponse()
  guildActivity(
    @CurrentUser() user: User,
    @Param('guildId', ParseUUIDPipe) guildId: string,
  ): Promise<GuildSteamActivityResponseDto> {
    return this.data.guildActivity(user.id, guildId);
  }

  @Get('users/:userId/steam')
  @UseGuards(SessionAuthGuard)
  @ApiCookieAuth('guildcore.session')
  @ApiTags('users')
  @ApiOperation({
    summary: "A member's Steam profile and games",
    description:
      'Visible to the user and to members of a shared guild while the user shows Steam on their profile. Games appear only for public Steam libraries.',
  })
  @ApiOkResponse({ type: MemberSteamProfileResponseDto })
  @ApiNotFoundResponse({ description: 'No visible Steam profile' })
  @ApiUnauthorizedResponse()
  memberProfile(
    @CurrentUser() user: User,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<MemberSteamProfileResponseDto> {
    return this.data.memberProfile(user.id, userId);
  }

  private apiUrl(): string {
    return this.config.getOrThrow<string>('apiUrl');
  }
}
