import { ApiProperty } from '@nestjs/swagger';
import { GameTag } from './game-tag.entity';

export class GameTagResponseDto {
  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;
}

export function toGameTagResponse(tag: GameTag): GameTagResponseDto {
  return {
    slug: tag.slug,
    name: tag.name,
  };
}
