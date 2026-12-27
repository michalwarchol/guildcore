import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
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

/** 32 random or hashed bytes, as base64url. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export class SteamDesktopStartRequestDto {
  @ApiProperty({ description: 'SHA-256 of the code verifier, as base64url' })
  @Matches(TOKEN)
  codeChallenge: string;

  @ApiProperty({
    minimum: 1024,
    maximum: 65535,
    description: 'Where the app listens on 127.0.0.1 for the answer',
  })
  @IsInt()
  @Min(1024)
  @Max(65535)
  port: number;

  @ApiProperty({ description: 'Random value returned with the answer' })
  @Matches(TOKEN)
  state: string;
}

export class SteamDesktopCompleteRequestDto {
  @ApiProperty({ description: 'One-time code from the answer' })
  @Matches(TOKEN)
  code: string;

  @ApiProperty({ description: 'Secret behind the code challenge' })
  @Matches(TOKEN)
  codeVerifier: string;
}

const LOGIN_OUTCOMES = ['signed_in', 'not_linked', 'failed'] as const;

export class SteamDesktopLoginResponseDto {
  @ApiProperty({ enum: LOGIN_OUTCOMES })
  outcome: (typeof LOGIN_OUTCOMES)[number];
}

const LINK_OUTCOMES = [
  'linked',
  'already_linked',
  'failed',
  'cancelled',
] as const;

export class SteamDesktopLinkResponseDto {
  @ApiProperty({ enum: LINK_OUTCOMES })
  outcome: (typeof LINK_OUTCOMES)[number];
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
