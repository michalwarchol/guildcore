import { ApiProperty } from '@nestjs/swagger';
import { IsIn, Matches, ValidateIf } from 'class-validator';
import {
  VOICE_INPUT_MODES,
  type VoiceInputMode,
} from './voice-settings.entity';

/** Both the stored settings and the body that replaces them. */
export class VoiceSettingsDto {
  @ApiProperty({ enum: VOICE_INPUT_MODES })
  @IsIn(VOICE_INPUT_MODES)
  inputMode: VoiceInputMode;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'KeyV',
    description:
      'KeyboardEvent.code of the push-to-talk key; null when none is set',
  })
  @ValidateIf((settings: VoiceSettingsDto) => settings.voiceKey !== null)
  @Matches(/^[A-Za-z0-9]{1,32}$/)
  voiceKey: string | null;
}
