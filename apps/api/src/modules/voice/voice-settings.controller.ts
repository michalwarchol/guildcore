import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { User } from '../users/user.entity';
import { VoiceSettingsDto } from './voice-settings.dto';
import { VoiceSettingsService } from './voice-settings.service';

@ApiTags('voice')
@ApiCookieAuth('guildcore.session')
@Controller('voice/settings')
@UseGuards(SessionAuthGuard)
export class VoiceSettingsController {
  constructor(private readonly settings: VoiceSettingsService) {}

  @Get()
  @ApiOperation({ summary: 'How the caller transmits in voice calls' })
  @ApiOkResponse({ type: VoiceSettingsDto })
  @ApiUnauthorizedResponse()
  get(@CurrentUser() user: User): Promise<VoiceSettingsDto> {
    return this.settings.get(user.id);
  }

  @Put()
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({ summary: 'Replace the voice settings of the caller' })
  @ApiOkResponse({ type: VoiceSettingsDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  save(
    @CurrentUser() user: User,
    @Body() body: VoiceSettingsDto,
  ): Promise<VoiceSettingsDto> {
    return this.settings.save(user.id, body);
  }
}
