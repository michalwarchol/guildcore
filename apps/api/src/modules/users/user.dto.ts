import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';
import { parseFormBoolean } from '../../storage/images';
import { StoredImages } from '../../storage/stored-images.service';
import { User } from './user.entity';

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'john_doe' })
  username: string;

  @ApiProperty({ example: 'john.doe@michalwarchol.com' })
  email: string;

  @ApiProperty({ example: 'John Doe' })
  displayName: string;

  @ApiProperty({ nullable: true, example: null })
  avatarUrl: string | null;
}

export async function toUserResponse(
  user: User,
  images: StoredImages,
): Promise<UserResponseDto> {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: await images.sign(user.avatarKey),
  };
}

export class UpdateProfileRequestDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 64 })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  displayName?: string;

  @ApiPropertyOptional({
    type: 'boolean',
    description:
      'Remove the stored avatar. Cannot be combined with an avatar file.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseFormBoolean(value))
  @IsBoolean()
  clearAvatar?: boolean;
}
