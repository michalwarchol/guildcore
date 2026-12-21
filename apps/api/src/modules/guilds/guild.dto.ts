import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  ValidateIf,
} from 'class-validator';
import { parseFormBoolean } from '../../storage/images';
import { StoredImages } from '../../storage/stored-images.service';
import { Guild } from './guild.entity';
import { GuildMember } from './guild-member.entity';
import { MEMBER_TIERS, type MemberTier } from './permissions';

export class CreateGuildRequestDto {
  @ApiProperty({ minLength: 1, maxLength: 100 })
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 500, nullable: true })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString()
  @Length(1, 500)
  description?: string | null;
}

export class UpdateGuildRequestDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  name?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === '' ? null : value))
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString()
  @Length(1, 500)
  description?: string | null;

  @ApiPropertyOptional({
    type: 'boolean',
    description:
      'Remove the stored icon. Cannot be combined with an icon file.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseFormBoolean(value))
  @IsBoolean()
  clearIcon?: boolean;
}

export class GuildMembershipResponseDto {
  @ApiProperty({ format: 'date-time' })
  joinedAt: string;

  @ApiProperty({ nullable: true })
  nickname: string | null;
}

export class GuildResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true })
  description: string | null;

  @ApiProperty({ nullable: true })
  iconUrl: string | null;

  @ApiProperty({ format: 'uuid' })
  ownerId: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;
}

export class GuildDetailResponseDto extends GuildResponseDto {
  @ApiProperty({ type: GuildMembershipResponseDto })
  membership: GuildMembershipResponseDto;
}

export async function toGuildResponse(
  guild: Guild,
  images: StoredImages,
): Promise<GuildResponseDto> {
  return {
    id: guild.id,
    name: guild.name,
    description: guild.description,
    iconUrl: await images.sign(guild.iconKey),
    ownerId: guild.ownerId,
    createdAt: guild.createdAt.toISOString(),
    updatedAt: guild.updatedAt.toISOString(),
  };
}

export class GuildMemberResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  username: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty({ nullable: true })
  avatarUrl: string | null;

  @ApiProperty({ format: 'date-time' })
  joinedAt: string;

  @ApiProperty({
    enum: MEMBER_TIERS,
    description:
      'administrator: has ADMINISTRATOR; moderator: has MANAGE_GUILD; member: anything else',
  })
  tier: MemberTier;
}

export class UpdateMemberTierRequestDto {
  @ApiProperty({ enum: MEMBER_TIERS })
  @IsIn(MEMBER_TIERS)
  tier: MemberTier;
}

export class GuildMemberListResponseDto {
  @ApiProperty({ format: 'uuid' })
  ownerId: string;

  @ApiProperty()
  canManageMembers: boolean;

  @ApiProperty({ enum: MEMBER_TIERS, description: "The caller's own tier" })
  viewerTier: MemberTier;

  @ApiProperty({
    type: GuildMemberResponseDto,
    isArray: true,
    description:
      'Members with an open connection, the caller included, highest role first',
  })
  online: GuildMemberResponseDto[];

  @ApiProperty({
    type: GuildMemberResponseDto,
    isArray: true,
    description: 'Every other member, highest role first',
  })
  offline: GuildMemberResponseDto[];
}

type ListedMemberSource = {
  id: string;
  username: string;
  displayName: string;
  avatarKey: string | null;
  joinedAt: Date;
  tier: MemberTier;
};

export interface GuildMemberListSource {
  ownerId: string;
  canManageMembers: boolean;
  viewerTier: MemberTier;
  online: ListedMemberSource[];
  offline: ListedMemberSource[];
}

export async function toGuildMemberList(
  list: GuildMemberListSource,
  images: StoredImages,
): Promise<GuildMemberListResponseDto> {
  return {
    ownerId: list.ownerId,
    canManageMembers: list.canManageMembers,
    viewerTier: list.viewerTier,
    online: await toGuildMembers(list.online, images),
    offline: await toGuildMembers(list.offline, images),
  };
}

function toGuildMembers(
  members: ListedMemberSource[],
  images: StoredImages,
): Promise<GuildMemberResponseDto[]> {
  return Promise.all(
    members.map(async (member) => ({
      id: member.id,
      username: member.username,
      displayName: member.displayName,
      avatarUrl: await images.sign(member.avatarKey),
      joinedAt: member.joinedAt.toISOString(),
      tier: member.tier,
    })),
  );
}

export async function toGuildDetail(
  guild: Guild,
  member: GuildMember,
  images: StoredImages,
): Promise<GuildDetailResponseDto> {
  const response = await toGuildResponse(guild, images);
  return {
    id: response.id,
    name: response.name,
    description: response.description,
    iconUrl: response.iconUrl,
    ownerId: response.ownerId,
    createdAt: response.createdAt,
    updatedAt: response.updatedAt,
    membership: {
      joinedAt: member.joinedAt.toISOString(),
      nickname: member.nickname,
    },
  };
}
