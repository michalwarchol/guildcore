import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { VoiceSettingsDto } from './voice-settings.dto';
import { VoiceSettings } from './voice-settings.entity';

@Injectable()
export class VoiceSettingsService {
  constructor(
    @InjectRepository(VoiceSettings)
    private readonly settings: Repository<VoiceSettings>,
  ) {}

  async get(userId: string): Promise<VoiceSettingsDto> {
    const saved = await this.settings.findOne({ where: { userId } });
    return {
      inputMode: saved?.inputMode ?? 'voice_activity',
      voiceKey: saved?.voiceKey ?? null,
    };
  }

  async save(
    userId: string,
    { inputMode, voiceKey }: VoiceSettingsDto,
  ): Promise<VoiceSettingsDto> {
    await this.settings.upsert({ userId, inputMode, voiceKey }, ['userId']);
    return { inputMode, voiceKey };
  }
}
