import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { GameTag } from './game-tag.entity';
import { GameTagsController } from './game-tags.controller';
import { GameTagsService } from './game-tags.service';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([GameTag])],
  controllers: [GameTagsController],
  providers: [GameTagsService],
  exports: [GameTagsService],
})
export class GameTagsModule {}
