import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { normalizeEmail, normalizeUsername } from '../users/identity';

class PasswordConfirmedDto {
  @ApiProperty({ maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword: string;
}

export class ChangeEmailRequestDto extends PasswordConfirmedDto {
  @ApiProperty({ example: 'john.doe@michalwarchol.com' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsEmail()
  @MaxLength(320)
  email: string;
}

export class ChangeUsernameRequestDto extends PasswordConfirmedDto {
  @ApiProperty({ example: 'john_doe' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeUsername(value) : value,
  )
  @IsString()
  @Matches(/^[a-z0-9_]{3,32}$/)
  username: string;
}

export class DeleteAccountRequestDto extends PasswordConfirmedDto {}
