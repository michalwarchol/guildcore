import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Patch,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { clientIp } from '../auth/client-info';
import { CurrentUser } from '../auth/current-user.decorator';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { clearSession } from '../auth/session-transport';
import { UserResponseDto } from '../users/user.dto';
import { User } from '../users/user.entity';
import {
  ChangeEmailRequestDto,
  ChangeUsernameRequestDto,
  DeleteAccountRequestDto,
} from './account.dto';
import { AccountService } from './account.service';

@ApiTags('users')
@ApiCookieAuth('guildcore.session')
@Controller('users/me')
@UseGuards(SessionAuthGuard, ThrottlerGuard, CsrfGuard)
@CsrfMode('token')
@ApiUnauthorizedResponse()
@ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
@ApiBadRequestResponse({
  description: 'Current password is wrong or the input is invalid',
})
export class AccountController {
  constructor(
    private readonly account: AccountService,
    private readonly config: ConfigService,
  ) {}

  @Patch('email')
  @ApiOperation({ summary: 'Change the email, confirmed with the password' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiConflictResponse({ description: 'Email is already registered' })
  changeEmail(
    @CurrentUser() user: User,
    @Body() body: ChangeEmailRequestDto,
    @Req() request: Request,
  ): Promise<UserResponseDto> {
    return this.account.changeEmail(
      user.id,
      body.email,
      body.currentPassword,
      clientIp(request),
    );
  }

  @Patch('username')
  @ApiOperation({ summary: 'Change the username, confirmed with the password' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiConflictResponse({ description: 'Username is already taken' })
  changeUsername(
    @CurrentUser() user: User,
    @Body() body: ChangeUsernameRequestDto,
    @Req() request: Request,
  ): Promise<UserResponseDto> {
    return this.account.changeUsername(
      user.id,
      body.username,
      body.currentPassword,
      clientIp(request),
    );
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete the account and sign out everywhere',
    description:
      'Messages and events the user created stay, with a null author.',
  })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'The user still owns guilds' })
  async deleteAccount(
    @CurrentUser() user: User,
    @Body() body: DeleteAccountRequestDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.account.deleteAccount(
      user.id,
      body.currentPassword,
      clientIp(request),
    );
    clearSession(request, response, this.config.getOrThrow<string>('apiUrl'));
  }
}
