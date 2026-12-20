import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export const STEAM_VISIBILITIES = ['public', 'private', 'unknown'] as const;
export type SteamVisibilityResponse = (typeof STEAM_VISIBILITIES)[number];

export const STEAM_LIBRARY_STATUSES = [
  'visible',
  'private',
  'unavailable',
] as const;
export type SteamLibraryStatus = (typeof STEAM_LIBRARY_STATUSES)[number];

export class SteamRedirectResponseDto {
  @ApiProperty({
    description: 'Steam sign-in page to send the browser to',
    example: 'https://steamcommunity.com/openid/login?openid.ns=…',
  })
  redirectUrl: string;
}

export class SteamLoginRequestDto {
  @ApiPropertyOptional({
    description: 'Invitation to accept after signing in',
    maxLength: 128,
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,128}$/)
  inviteToken?: string;
}

export class UpdateSteamSettingsRequestDto {
  @ApiProperty({
    description: 'Show the Steam account to members of shared guilds',
  })
  @IsBoolean()
  showOnProfile: boolean;
}

export class UnlinkSteamRequestDto {
  @ApiProperty({ maxLength: 128 })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword: string;
}

export class SteamPlayingDto {
  @ApiProperty({ description: 'Steam game id, as a string' })
  gameId: string;

  @ApiProperty({ example: 'Counter-Strike 2' })
  name: string;
}

export class SteamIntegrationResponseDto {
  @ApiProperty()
  linked: boolean;

  @ApiPropertyOptional({
    description: 'SteamID64, always a string',
    example: '76561197960287930',
  })
  steamId?: string;

  @ApiPropertyOptional({ nullable: true })
  personaName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl?: string | null;

  @ApiPropertyOptional({ nullable: true })
  profileUrl?: string | null;

  @ApiPropertyOptional({ enum: STEAM_VISIBILITIES })
  visibility?: SteamVisibilityResponse;

  @ApiPropertyOptional()
  showOnProfile?: boolean;

  @ApiPropertyOptional({ format: 'date-time' })
  linkedAt?: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  lastSyncedAt?: string | null;
}

export class SteamMemberActivityDto {
  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ nullable: true })
  personaName: string | null;

  @ApiProperty({ nullable: true })
  profileUrl: string | null;

  @ApiProperty({ type: SteamPlayingDto, nullable: true })
  playing: SteamPlayingDto | null;
}

export class GuildSteamActivityResponseDto {
  @ApiProperty({ type: SteamMemberActivityDto, isArray: true })
  members: SteamMemberActivityDto[];
}

export class SteamGameDto {
  @ApiProperty()
  appId: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true })
  iconUrl: string | null;

  @ApiProperty()
  playtimeMinutes: number;

  @ApiProperty()
  playtime2WeeksMinutes: number;
}

export class SteamProfileSummaryDto {
  @ApiProperty({ nullable: true })
  personaName: string | null;

  @ApiProperty({ nullable: true })
  avatarUrl: string | null;

  @ApiProperty({ nullable: true })
  profileUrl: string | null;

  @ApiProperty({ enum: STEAM_VISIBILITIES })
  visibility: SteamVisibilityResponse;

  @ApiProperty({ type: SteamPlayingDto, nullable: true })
  playing: SteamPlayingDto | null;
}

export class SteamGamesDto {
  @ApiProperty({
    enum: STEAM_LIBRARY_STATUSES,
    description: "Whether the member's library could be read",
  })
  status: SteamLibraryStatus;

  @ApiProperty({
    type: SteamGameDto,
    isArray: true,
    description: 'Most played in the past two weeks',
  })
  recent: SteamGameDto[];

  @ApiProperty({
    type: SteamGameDto,
    isArray: true,
    description: "Games in both libraries, with the member's playtime",
  })
  shared: SteamGameDto[];

  @ApiProperty({
    enum: [...STEAM_LIBRARY_STATUSES, 'not_linked'],
    nullable: true,
    description:
      "Whether the caller's own library could be compared; null when viewing yourself",
  })
  viewerLibrary: SteamLibraryStatus | 'not_linked' | null;
}

export class MemberSteamProfileResponseDto {
  @ApiProperty({ type: SteamProfileSummaryDto })
  profile: SteamProfileSummaryDto;

  @ApiProperty({ type: SteamGamesDto })
  games: SteamGamesDto;
}
