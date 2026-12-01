import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { SessionAuthGuard } from '../auth/session-auth.guard';
import { GameTagResponseDto, toGameTagResponse } from './game-tag.dto';
import { GameTagsService } from './game-tags.service';

@ApiTags('game-tags')
@ApiCookieAuth('guildcore.session')
@Controller('game-tags')
@UseGuards(SessionAuthGuard)
export class GameTagsController {
  constructor(private readonly gameTags: GameTagsService) {}

  @Get()
  @ApiOperation({ summary: 'List games that can be attached to a channel' })
  @ApiOkResponse({ type: GameTagResponseDto, isArray: true })
  @ApiUnauthorizedResponse()
  async list(): Promise<GameTagResponseDto[]> {
    const tags = await this.gameTags.list();
    return tags.map(toGameTagResponse);
  }
}
