import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GameTag } from './game-tag.entity';

@Injectable()
export class GameTagsService {
  constructor(
    @InjectRepository(GameTag)
    private readonly tags: Repository<GameTag>,
  ) {}

  list(): Promise<GameTag[]> {
    return this.tags.find({ order: { position: 'ASC', slug: 'ASC' } });
  }

  async assertKnown(slug: string | null | undefined): Promise<void> {
    if (slug == null) {
      return;
    }
    const found = await this.tags.existsBy({ slug });
    if (!found) {
      throw new BadRequestException('gameTag must be a known game');
    }
  }
}
