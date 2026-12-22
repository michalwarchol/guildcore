import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { VoiceSettingsDto } from './voice-settings.dto';

export class VoiceJoinResponseDto {
  @ApiProperty({ description: 'LiveKit address the client connects to' })
  url: string;

  @ApiProperty({
    description:
      'Short-lived LiveKit token for this channel only. Not a Guildcore credential.',
  })
  token: string;

  @ApiProperty({ description: 'False when the caller may only listen' })
  canSpeak: boolean;

  @ApiProperty({
    type: VoiceSettingsDto,
    description:
      'Sent with the token so the client knows the input mode before it opens the microphone',
  })
  settings: VoiceSettingsDto;
}

export class VoiceParticipantResponseDto {
  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ format: 'date-time' })
  joinedAt: string;
}

export class VoiceChannelRosterResponseDto {
  @ApiProperty({ format: 'uuid' })
  channelId: string;

  @ApiProperty({
    type: VoiceParticipantResponseDto,
    isArray: true,
    description: 'Everyone in the channel, longest there first',
  })
  @Type(() => VoiceParticipantResponseDto)
  participants: VoiceParticipantResponseDto[];
}

export class GuildVoiceResponseDto {
  @ApiProperty({
    type: VoiceChannelRosterResponseDto,
    isArray: true,
    description: 'Voice channels with someone in them; the others are empty',
  })
  @Type(() => VoiceChannelRosterResponseDto)
  channels: VoiceChannelRosterResponseDto[];
}

export interface VoiceParticipant {
  userId: string;
  joinedAt: string;
}

/** Sent to `guild:{id}` with everyone in the channel, never a difference. */
export interface VoiceParticipantsEvent {
  guildId: string;
  channelId: string;
  participants: VoiceParticipant[];
}
