import {
  BadRequestException,
  Body,
  Controller,
  forwardRef,
  Get,
  Inject,
  Patch,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { StoredUpload } from '@nestjs/storage';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  commitUpload,
  DiscardFailedUploadInterceptor,
} from '../../storage/discard-failed-upload.interceptor';
import { imageUpload } from '../../storage/images';
import { StoredImages } from '../../storage/stored-images.service';
import { AuthService } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { User } from './user.entity';
import {
  toUserResponse,
  UpdateProfileRequestDto,
  UserResponseDto,
} from './user.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiCookieAuth('guildcore.session')
@Controller('users')
@UseGuards(SessionAuthGuard)
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly images: StoredImages,
    @Inject(forwardRef(() => AuthService))
    private readonly auth: AuthService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Return the authenticated user' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse()
  me(@CurrentUser() user: User): Promise<UserResponseDto> {
    return toUserResponse(user, this.images);
  }

  @Patch('me')
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @UseInterceptors(
    DiscardFailedUploadInterceptor,
    FileInterceptor('avatar', imageUpload('user-avatars')),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        displayName: { type: 'string' },
        avatar: { type: 'string', format: 'binary' },
        clearAvatar: { type: 'boolean' },
        primaryGuildId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiOperation({ summary: 'Update the authenticated user profile' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'Origin or CSRF token was rejected' })
  async updateMe(
    @CurrentUser() user: User,
    @Body() body: UpdateProfileRequestDto,
    @UploadedFile() avatar: StoredUpload | undefined,
    @Req() request: Request,
  ): Promise<UserResponseDto> {
    if (avatar && body.clearAvatar) {
      throw new BadRequestException(
        'Send either an avatar file or clearAvatar',
      );
    }
    const updated = await this.users.updateProfile(user.id, {
      displayName: body.displayName,
      avatarKey: avatar ? avatar.key : body.clearAvatar ? null : undefined,
      primaryGuildId: body.primaryGuildId,
    });
    commitUpload(request);
    await this.auth.recordProfileUpdate(user.id, request.ip ?? null);
    return toUserResponse(updated, this.images);
  }
}
