import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  ApiCookieAuth,
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { UserResponseDto } from '../users/user.dto';
import { AuthService } from './auth.service';
import {
  ChangePasswordRequestDto,
  LoginRequestDto,
  RegisterRequestDto,
} from './auth.dto';
import { clientInfo, clientIp } from './client-info';
import { CsrfGuard, CsrfMode } from './csrf.guard';
import {
  type AuthenticatedRequest,
  SessionAuthGuard,
} from './session-auth.guard';
import {
  clearSession,
  readSessionToken,
  writeSession,
} from './session-transport';

@ApiTags('auth')
@Controller('auth')
@UseGuards(CsrfGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post('register')
  @HttpCode(201)
  @CsrfMode('origin')
  @UseGuards(ThrottlerGuard)
  @ApiOperation({ summary: 'Create an account and start a session' })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiForbiddenResponse({ description: 'Origin is not allowed' })
  register(
    @Body() body: RegisterRequestDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<UserResponseDto> {
    return this.establish(
      this.auth.register(body, clientInfo(request)),
      request,
      response,
    );
  }

  @Post('login')
  @HttpCode(200)
  @CsrfMode('origin')
  @UseGuards(ThrottlerGuard)
  @ApiCookieAuth('guildcore.session')
  @ApiOperation({ summary: 'Start a session with email and password' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  @ApiForbiddenResponse({ description: 'Origin is not allowed' })
  login(
    @Body() body: LoginRequestDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<UserResponseDto> {
    return this.establish(
      this.auth.login(body, clientInfo(request)),
      request,
      response,
    );
  }

  @Post('logout')
  @HttpCode(204)
  @CsrfMode('logout')
  @ApiCookieAuth('guildcore.session')
  @ApiOperation({ summary: 'Revoke the current session' })
  @ApiNoContentResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const rawToken = readSessionToken(request);
    await this.auth.logout(rawToken, clientIp(request));
    clearSession(request, response, this.config.getOrThrow<string>('apiUrl'));
  }

  @Post('password')
  @HttpCode(204)
  @CsrfMode('token')
  @UseGuards(SessionAuthGuard, ThrottlerGuard)
  @ApiCookieAuth('guildcore.session')
  @ApiOperation({
    summary: 'Change the password and sign out every other session',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({
    description: 'Current password is wrong or the new one is invalid',
  })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  async changePassword(
    @Body() body: ChangePasswordRequestDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    const { currentUser, sessionId } = request;
    if (!currentUser || !sessionId) {
      throw new UnauthorizedException();
    }
    await this.auth.changePassword(
      currentUser.id,
      sessionId,
      body,
      clientIp(request),
    );
  }

  private async establish(
    pending: ReturnType<AuthService['register']>,
    request: Request,
    response: Response,
  ): Promise<UserResponseDto> {
    const result = await pending;
    writeSession(
      request,
      response,
      this.config.getOrThrow<string>('apiUrl'),
      result.session.token,
    );
    return result.profile;
  }
}
