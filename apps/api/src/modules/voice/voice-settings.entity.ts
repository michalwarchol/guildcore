import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

export const VOICE_INPUT_MODES = ['voice_activity', 'push_to_talk'] as const;

export type VoiceInputMode = (typeof VOICE_INPUT_MODES)[number];

/** How a user transmits in calls. Users who never saved it have no row. */
@Entity({ name: 'voice_settings' })
export class VoiceSettings {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({
    name: 'input_mode',
    type: 'varchar',
    length: 32,
    default: 'voice_activity',
  })
  inputMode: VoiceInputMode;

  /** A `KeyboardEvent.code`, kept while push-to-talk is off. */
  @Column({ name: 'voice_key', type: 'varchar', length: 32, nullable: true })
  voiceKey: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
