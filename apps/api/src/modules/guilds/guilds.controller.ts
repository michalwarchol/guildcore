import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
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
import { CurrentUser } from '../auth/current-user.decorator';
import { CsrfGuard, CsrfMode } from '../auth/csrf.guard';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { User } from '../users/user.entity';
import {
  CreateGuildRequestDto,
  GuildDetailResponseDto,
  GuildMemberListResponseDto,
  GuildResponseDto,
  UpdateGuildRequestDto,
  UpdateMemberTierRequestDto,
  toGuildDetail,
  toGuildMemberList,
  toGuildResponse,
} from './guild.dto';
import { GuildsService } from './guilds.service';

@ApiTags('guilds')
@ApiCookieAuth('guildcore.session')
@Controller('guilds')
@UseGuards(SessionAuthGuard)
export class GuildsController {
  constructor(
    private readonly guilds: GuildsService,
    private readonly images: StoredImages,
  ) {}

  @Post()
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @UseInterceptors(
    DiscardFailedUploadInterceptor,
    FileInterceptor('icon', imageUpload('guild-icons')),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string' },
        description: { type: 'string', nullable: true },
        icon: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({ summary: 'Create a guild' })
  @ApiCreatedResponse({ type: GuildResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  async create(
    @CurrentUser() user: User,
    @Body() body: CreateGuildRequestDto,
    @UploadedFile() icon: StoredUpload | undefined,
    @Req() request: Request,
  ): Promise<GuildResponseDto> {
    const guild = await this.guilds.create(user.id, {
      name: body.name,
      description: body.description,
      iconKey: icon?.key ?? null,
    });
    commitUpload(request);
    return toGuildResponse(guild, this.images);
  }

  @Get()
  @ApiOperation({ summary: 'List guilds the caller belongs to' })
  @ApiOkResponse({ type: GuildResponseDto, isArray: true })
  @ApiUnauthorizedResponse()
  async list(@CurrentUser() user: User): Promise<GuildResponseDto[]> {
    const guilds = await this.guilds.listForUser(user.id);
    return Promise.all(
      guilds.map((guild) => toGuildResponse(guild, this.images)),
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a guild the caller belongs to' })
  @ApiOkResponse({ type: GuildDetailResponseDto })
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  async get(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<GuildDetailResponseDto> {
    const { guild, member } = await this.guilds.getForMember(user.id, id);
    return toGuildDetail(guild, member, this.images);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'List members of a guild' })
  @ApiOkResponse({ type: GuildMemberListResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async listMembers(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<GuildMemberListResponseDto> {
    const list = await this.guilds.listMembers(user.id, id);
    return toGuildMemberList(list, this.images);
  }

  @Patch(':id')
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @UseInterceptors(
    DiscardFailedUploadInterceptor,
    FileInterceptor('icon', imageUpload('guild-icons')),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string', nullable: true },
        icon: { type: 'string', format: 'binary' },
        clearIcon: { type: 'boolean' },
      },
    },
  })
  @ApiOperation({ summary: 'Update a guild' })
  @ApiOkResponse({ type: GuildResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async update(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateGuildRequestDto,
    @UploadedFile() icon: StoredUpload | undefined,
    @Req() request: Request,
  ): Promise<GuildResponseDto> {
    if (icon && body.clearIcon) {
      throw new BadRequestException('Send either an icon file or clearIcon');
    }
    const guild = await this.guilds.update(user.id, id, {
      name: body.name,
      description: body.description,
      iconKey: icon ? icon.key : body.clearIcon ? null : undefined,
    });
    commitUpload(request);
    return toGuildResponse(guild, this.images);
  }

  @Put(':id/members/:userId/tier')
  @HttpCode(204)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({
    summary: "Change a member's tier",
    description:
      "Administrators may set any tier; moderators may set member or moderator on members not above them. Nobody can change their own tier or the owner's.",
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async setMemberTier(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: UpdateMemberTierRequestDto,
  ): Promise<void> {
    await this.guilds.setMemberTier(user.id, id, userId, body.tier);
  }

  @Delete(':id/members/:userId')
  @HttpCode(204)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({ summary: 'Remove a member from a guild' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async removeMember(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    await this.guilds.removeMember(user.id, id, userId);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @CsrfMode('token')
  @ApiOperation({ summary: 'Delete a guild' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  async remove(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.guilds.remove(user.id, id);
  }
}
